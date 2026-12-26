package recoveryagent

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	autoscalingv1 "k8s.io/api/autoscaling/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"k8s.io/client-go/kubernetes"
	"k8s.io/client-go/kubernetes/fake"
	k8stesting "k8s.io/client-go/testing"
)

func int32Ptr(v int32) *int32 { return &v }

func attachScaleReactors(client *fake.Clientset) {
	client.PrependReactor("get", "statefulsets", func(action k8stesting.Action) (bool, runtime.Object, error) {
		if action.GetSubresource() != "scale" {
			return false, nil, nil
		}
		ga := action.(k8stesting.GetAction)
		ss, err := client.Tracker().Get(appsv1.SchemeGroupVersion.WithResource("statefulsets"), ga.GetNamespace(), ga.GetName())
		if err != nil {
			return true, nil, err
		}
		typed := ss.(*appsv1.StatefulSet)
		rep := int32(1)
		if typed.Spec.Replicas != nil {
			rep = *typed.Spec.Replicas
		}
		return true, &autoscalingv1.Scale{
			ObjectMeta: metav1.ObjectMeta{Name: typed.Name, Namespace: typed.Namespace},
			Spec:       autoscalingv1.ScaleSpec{Replicas: rep},
		}, nil
	})
	client.PrependReactor("update", "statefulsets", func(action k8stesting.Action) (bool, runtime.Object, error) {
		if action.GetSubresource() != "scale" {
			return false, nil, nil
		}
		ua := action.(k8stesting.UpdateAction)
		scale := ua.GetObject().(*autoscalingv1.Scale)
		obj, err := client.Tracker().Get(appsv1.SchemeGroupVersion.WithResource("statefulsets"), ua.GetNamespace(), scale.Name)
		if err != nil {
			return true, nil, err
		}
		typed := obj.(*appsv1.StatefulSet).DeepCopy()
		rep := scale.Spec.Replicas
		typed.Spec.Replicas = &rep
		if err := client.Tracker().Update(appsv1.SchemeGroupVersion.WithResource("statefulsets"), typed, ua.GetNamespace()); err != nil {
			return true, nil, err
		}
		return true, scale, nil
	})
}

func readyDeployment(ns, name string, replicas int32) *appsv1.Deployment {
	return &appsv1.Deployment{
		ObjectMeta: metav1.ObjectMeta{
			Name:       name,
			Namespace:  ns,
			Generation: 1,
		},
		Spec: appsv1.DeploymentSpec{
			Replicas: int32Ptr(replicas),
		},
		Status: appsv1.DeploymentStatus{
			ObservedGeneration: 1,
			Replicas:           replicas,
			UpdatedReplicas:    replicas,
			ReadyReplicas:      replicas,
			AvailableReplicas:  replicas,
		},
	}
}

func readyStatefulSet(ns, name string, replicas int32) *appsv1.StatefulSet {
	return &appsv1.StatefulSet{
		ObjectMeta: metav1.ObjectMeta{
			Name:       name,
			Namespace:  ns,
			Generation: 1,
		},
		Spec: appsv1.StatefulSetSpec{
			Replicas: int32Ptr(replicas),
		},
		Status: appsv1.StatefulSetStatus{
			ObservedGeneration: 1,
			Replicas:           replicas,
			UpdatedReplicas:    replicas,
			ReadyReplicas:      replicas,
			CurrentRevision:    "rev-1",
			UpdateRevision:     "rev-1",
		},
	}
}

func TestKubernetesExecutorRestartDeploymentAndRollout(t *testing.T) {
	client := fake.NewSimpleClientset(readyDeployment("prod", "web", 2))
	exec := KubernetesExecutor{
		ClientFactory: func(string) (kubernetes.Interface, error) { return client, nil },
		PollInterval:  5 * time.Millisecond,
	}
	if exec.Name() != "kubernetes" {
		t.Fatalf("expected executor name kubernetes, got %q", exec.Name())
	}

	out, err := exec.Execute(context.Background(), nil, Target{
		Executor:       "kubernetes",
		K8sNamespace:   "prod",
		K8sKind:        "Deployment",
		K8sName:        "web",
		AllowedActions: []string{"RESTART"},
	}, Action{Action: "RESTART"})
	if err != nil {
		t.Fatalf("unexpected error restarting deployment: %v", err)
	}
	if !strings.Contains(out, "Deployment/web") {
		t.Fatalf("expected output to reference Deployment/web, got %q", out)
	}

	updated, err := client.AppsV1().Deployments("prod").Get(context.Background(), "web", metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if updated.Spec.Template.Annotations["kubectl.kubernetes.io/restartedAt"] == "" {
		t.Fatal("expected kubectl.kubernetes.io/restartedAt annotation to be patched")
	}
}

func TestKubernetesExecutorRestartAndScaleStatefulSet(t *testing.T) {
	client := fake.NewSimpleClientset(readyStatefulSet("prod", "db", 2))
	attachScaleReactors(client)
	exec := KubernetesExecutor{
		ClientFactory: func(string) (kubernetes.Interface, error) { return client, nil },
		PollInterval:  5 * time.Millisecond,
	}

	if _, err := exec.Execute(context.Background(), nil, Target{
		Executor:       "kubernetes",
		K8sNamespace:   "prod",
		K8sKind:        "StatefulSet",
		K8sName:        "db",
		AllowedActions: []string{"RESTART"},
	}, Action{Action: "RESTART"}); err != nil {
		t.Fatalf("restart statefulset error: %v", err)
	}

	ss, err := client.AppsV1().StatefulSets("prod").Get(context.Background(), "db", metav1.GetOptions{})
	if err != nil {
		t.Fatal(err)
	}
	if ss.Spec.Template.Annotations["kubectl.kubernetes.io/restartedAt"] == "" {
		t.Fatal("expected StatefulSet restartedAt annotation")
	}

	// Simulate controller updating status after scale
	go func() {
		time.Sleep(15 * time.Millisecond)
		s, err := client.AppsV1().StatefulSets("prod").Get(context.Background(), "db", metav1.GetOptions{})
		if err == nil {
			s.Status.Replicas = 4
			s.Status.UpdatedReplicas = 4
			s.Status.ReadyReplicas = 4
			_, _ = client.AppsV1().StatefulSets("prod").UpdateStatus(context.Background(), s, metav1.UpdateOptions{})
		}
	}()

	if _, err := exec.Execute(context.Background(), nil, Target{
		Executor:       "kubernetes",
		K8sNamespace:   "prod",
		K8sKind:        "StatefulSet",
		K8sName:        "db",
		AllowedActions: []string{"SCALE"},
		MinReplicas:    1,
		MaxReplicas:    5,
	}, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "4"}}); err != nil {
		t.Fatalf("scale statefulset error: %v", err)
	}

	// Out-of-bounds replica count must be rejected
	if _, err := exec.Execute(context.Background(), nil, Target{
		Executor:       "kubernetes",
		K8sNamespace:   "prod",
		K8sKind:        "StatefulSet",
		K8sName:        "db",
		AllowedActions: []string{"SCALE"},
		MinReplicas:    1,
		MaxReplicas:    5,
	}, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "9"}}); err == nil {
		t.Fatal("expected error when replicas exceeds MaxReplicas")
	}
}

func TestKubernetesExecutorRolloutTimeoutFails(t *testing.T) {
	dep := readyDeployment("prod", "stuck", 2)
	dep.Status.ReadyReplicas = 1 // not ready
	client := fake.NewSimpleClientset(dep)
	exec := KubernetesExecutor{
		ClientFactory: func(string) (kubernetes.Interface, error) { return client, nil },
		PollInterval:  5 * time.Millisecond,
	}

	ctx, cancel := context.WithTimeout(context.Background(), 35*time.Millisecond)
	defer cancel()
	_, err := exec.Execute(ctx, nil, Target{
		Executor:       "kubernetes",
		K8sNamespace:   "prod",
		K8sKind:        "Deployment",
		K8sName:        "stuck",
		AllowedActions: []string{"RESTART"},
	}, Action{Action: "RESTART"})
	if err == nil {
		t.Fatal("expected rollout timeout error when ReadyReplicas < desired")
	}
}

func TestKubernetesExecutorValidatesAllowlistAndAgentDispatch(t *testing.T) {
	client := fake.NewSimpleClientset(readyDeployment("prod", "api", 2))
	exec := KubernetesExecutor{
		ClientFactory: func(string) (kubernetes.Interface, error) { return client, nil },
		PollInterval:  5 * time.Millisecond,
	}

	if _, err := exec.Execute(context.Background(), nil, Target{
		Executor: "kubernetes",
		K8sKind:  "Deployment",
		K8sName:  "api",
	}, Action{Action: "RESTART"}); err == nil {
		t.Fatal("expected error when k8s_namespace is missing")
	}
	if _, err := exec.Execute(context.Background(), nil, Target{
		Executor:     "kubernetes",
		K8sNamespace: "prod",
		K8sKind:      "DaemonSet",
		K8sName:      "api",
	}, Action{Action: "RESTART"}); err == nil {
		t.Fatal("expected error for unsupported k8s_kind DaemonSet")
	}

	secret := "phase5-k8s-secret"
	action := Action{
		ID:         "plan-k8s-api",
		AppID:      "app-test",
		ServiceID:  "k8s-api",
		Action:     "RESTART",
		State:      "DISPATCHED",
		ExpiresAt:  time.Now().UTC().Add(time.Minute),
		Parameters: map[string]string{},
	}
	action = testLeasedAction(action)
	params, _ := json.Marshal(action.Parameters)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(action.ID + "|" + action.AppID + "|" + action.ServiceID + "|" + action.Action + "|" + action.ExpiresAt.UTC().Truncate(time.Microsecond).Format(time.RFC3339Nano) + "|" + string(params)))
	action.SignedToken = hex.EncodeToString(mac.Sum(nil))

	var reportedStatus string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/agent/poll":
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/result":
			var res resultPayload
			_ = json.NewDecoder(r.Body).Decode(&res)
			reportedStatus = res.Status
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer server.Close()

	agent, err := New(Config{
		GatewayURL:    server.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		ActionTimeout: "2s",
		StateFile:     filepath.Join(t.TempDir(), "state.json"),
		Targets: map[string]Target{
			"k8s-api": {
				Executor:       "kubernetes",
				K8sNamespace:   "prod",
				K8sKind:        "Deployment",
				K8sName:        "api",
				AllowedActions: []string{"RESTART"},
			},
		},
	}, server.Client(), nil)
	if err != nil {
		t.Fatal(err)
	}
	agent.Executors["kubernetes"] = exec

	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if reportedStatus != "SUCCEEDED" {
		t.Fatalf("expected SUCCEEDED, got %q", reportedStatus)
	}
}

func TestKubernetesRolloutWaitsUntilNoOldReplicasLeft(t *testing.T) {
	dep := readyDeployment("prod", "web", 2)
	dep.Status.Replicas = 3 // 1 old replica still terminating
	client := fake.NewSimpleClientset(dep)

	ready, err := isWorkloadReady(context.Background(), client, "prod", "Deployment", "web", 2)
	if err != nil {
		t.Fatal(err)
	}
	if ready {
		t.Fatal("expected isWorkloadReady=false while old replicas are still present (Replicas=3, UpdatedReplicas=2)")
	}

	dep.Status.Replicas = 2
	dep.Status.UnavailableReplicas = 1
	_, _ = client.AppsV1().Deployments("prod").UpdateStatus(context.Background(), dep, metav1.UpdateOptions{})
	ready, err = isWorkloadReady(context.Background(), client, "prod", "Deployment", "web", 2)
	if err != nil {
		t.Fatal(err)
	}
	if ready {
		t.Fatal("expected isWorkloadReady=false while UnavailableReplicas=1")
	}
}
