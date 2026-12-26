package recoveryagent

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/types"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/rest"
	"k8s.io/client-go/tools/clientcmd"
)

// KubernetesExecutor executes locally allowlisted Deployment and StatefulSet
// restart/scale actions via client-go and verifies rollout completion.
type KubernetesExecutor struct {
	ClientFactory func(kubeconfig string) (kubernetes.Interface, error)
	PollInterval  time.Duration
}

func (KubernetesExecutor) Name() string {
	return "kubernetes"
}

func (e KubernetesExecutor) Execute(ctx context.Context, _ CommandRunner, target Target, action Action) (string, error) {
	ns := strings.TrimSpace(target.K8sNamespace)
	name := strings.TrimSpace(target.K8sName)
	kind, err := normalizeK8sKind(target.K8sKind)
	if err != nil {
		return "", err
	}
	if ns == "" || name == "" {
		return "", errors.New("local allowlist requires k8s_namespace and k8s_name")
	}

	client, err := e.getClient(target.Kubeconfig)
	if err != nil {
		return "", fmt.Errorf("kubernetes client: %w", err)
	}

	act := strings.ToUpper(strings.TrimSpace(action.Action))
	switch act {
	case "RESTART":
		desired, err := e.rolloutRestart(ctx, client, ns, kind, name)
		if err != nil {
			return "", err
		}
		if err := e.waitForRollout(ctx, client, ns, kind, name, desired); err != nil {
			return "", err
		}
		return fmt.Sprintf("restarted %s/%s in namespace %s (rollout ready, replicas=%d)", kind, name, ns, desired), nil

	case "SCALE", "SCALE_UP":
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		desired := int32(replicas)
		if err := e.scaleWorkload(ctx, client, ns, kind, name, desired); err != nil {
			return "", err
		}
		if err := e.waitForRollout(ctx, client, ns, kind, name, desired); err != nil {
			return "", err
		}
		return fmt.Sprintf("scaled %s/%s in namespace %s to %d replicas (rollout ready)", kind, name, ns, desired), nil

	default:
		return "", fmt.Errorf("unsupported Kubernetes action %q", action.Action)
	}
}

func (e KubernetesExecutor) getClient(kubeconfig string) (kubernetes.Interface, error) {
	if e.ClientFactory != nil {
		return e.ClientFactory(kubeconfig)
	}
	return defaultK8sClient(kubeconfig)
}

func defaultK8sClient(kubeconfig string) (kubernetes.Interface, error) {
	path := strings.TrimSpace(kubeconfig)
	if path == "" {
		if cfg, err := rest.InClusterConfig(); err == nil {
			return kubernetes.NewForConfig(cfg)
		}
		path = strings.TrimSpace(os.Getenv("KUBECONFIG"))
		if path == "" {
			if home, err := os.UserHomeDir(); err == nil && home != "" {
				path = filepath.Join(home, ".kube", "config")
			}
		}
	}
	cfg, err := clientcmd.BuildConfigFromFlags("", path)
	if err != nil {
		return nil, err
	}
	return kubernetes.NewForConfig(cfg)
}

func normalizeK8sKind(raw string) (string, error) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "deployment", "deployments":
		return "Deployment", nil
	case "statefulset", "statefulsets":
		return "StatefulSet", nil
	default:
		return "", fmt.Errorf("unsupported k8s_kind %q (must be Deployment or StatefulSet)", raw)
	}
}

func (e KubernetesExecutor) rolloutRestart(ctx context.Context, client kubernetes.Interface, ns, kind, name string) (int32, error) {
	patchBody, err := json.Marshal(map[string]interface{}{
		"spec": map[string]interface{}{
			"template": map[string]interface{}{
				"metadata": map[string]interface{}{
					"annotations": map[string]string{
						"kubectl.kubernetes.io/restartedAt": time.Now().UTC().Format(time.RFC3339),
					},
				},
			},
		},
	})
	if err != nil {
		return 0, err
	}

	switch kind {
	case "Deployment":
		dep, err := client.AppsV1().Deployments(ns).Patch(ctx, name, types.StrategicMergePatchType, patchBody, metav1.PatchOptions{})
		if err != nil {
			return 0, err
		}
		if dep.Spec.Replicas != nil {
			return *dep.Spec.Replicas, nil
		}
		return 1, nil
	case "StatefulSet":
		ss, err := client.AppsV1().StatefulSets(ns).Patch(ctx, name, types.StrategicMergePatchType, patchBody, metav1.PatchOptions{})
		if err != nil {
			return 0, err
		}
		if ss.Spec.Replicas != nil {
			return *ss.Spec.Replicas, nil
		}
		return 1, nil
	default:
		return 0, fmt.Errorf("unsupported k8s_kind %q", kind)
	}
}

func (e KubernetesExecutor) scaleWorkload(ctx context.Context, client kubernetes.Interface, ns, kind, name string, replicas int32) error {
	switch kind {
	case "Deployment":
		scale, err := client.AppsV1().Deployments(ns).GetScale(ctx, name, metav1.GetOptions{})
		if err != nil {
			return err
		}
		scale.Spec.Replicas = replicas
		_, err = client.AppsV1().Deployments(ns).UpdateScale(ctx, name, scale, metav1.UpdateOptions{})
		return err
	case "StatefulSet":
		scale, err := client.AppsV1().StatefulSets(ns).GetScale(ctx, name, metav1.GetOptions{})
		if err != nil {
			return err
		}
		scale.Spec.Replicas = replicas
		_, err = client.AppsV1().StatefulSets(ns).UpdateScale(ctx, name, scale, metav1.UpdateOptions{})
		return err
	default:
		return fmt.Errorf("unsupported k8s_kind %q", kind)
	}
}

func (e KubernetesExecutor) waitForRollout(ctx context.Context, client kubernetes.Interface, ns, kind, name string, desired int32) error {
	interval := e.PollInterval
	if interval <= 0 {
		interval = 500 * time.Millisecond
	}
	for {
		ready, err := isWorkloadReady(ctx, client, ns, kind, name, desired)
		if err != nil {
			return err
		}
		if ready {
			return nil
		}
		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return fmt.Errorf("rollout check timed out for %s/%s in %s: %w", kind, name, ns, ctx.Err())
		case <-timer.C:
		}
	}
}

func isWorkloadReady(ctx context.Context, client kubernetes.Interface, ns, kind, name string, desired int32) (bool, error) {
	switch kind {
	case "Deployment":
		dep, err := client.AppsV1().Deployments(ns).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return false, err
		}
		return dep.Status.ObservedGeneration >= dep.Generation &&
			dep.Status.UpdatedReplicas >= desired &&
			dep.Status.Replicas == dep.Status.UpdatedReplicas &&
			dep.Status.ReadyReplicas >= desired &&
			dep.Status.AvailableReplicas >= desired &&
			dep.Status.UnavailableReplicas == 0, nil
	case "StatefulSet":
		ss, err := client.AppsV1().StatefulSets(ns).Get(ctx, name, metav1.GetOptions{})
		if err != nil {
			return false, err
		}
		revOK := ss.Status.UpdateRevision == "" || ss.Status.CurrentRevision == ss.Status.UpdateRevision
		return ss.Status.ObservedGeneration >= ss.Generation &&
			ss.Status.UpdatedReplicas >= desired &&
			ss.Status.Replicas == desired &&
			ss.Status.ReadyReplicas >= desired &&
			revOK, nil
	default:
		return false, fmt.Errorf("unsupported k8s_kind %q", kind)
	}
}
