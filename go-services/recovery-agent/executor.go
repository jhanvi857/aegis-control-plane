package recoveryagent

import (
	"context"
	"strings"
)

// Executor executes a validated, locally allowlisted recovery action against a runtime.
type Executor interface {
	Name() string
	Execute(ctx context.Context, runner CommandRunner, target Target, action Action) (string, error)
}

func defaultExecutors() map[string]Executor {
	docker := DockerExecutor{}
	systemd := SystemdExecutor{}
	k8s := KubernetesExecutor{}
	ecsExec := AWSECSExecutor{}
	ec2Exec := AWSEC2Executor{}
	render := RenderExecutor{}
	railway := RailwayExecutor{}
	return map[string]Executor{
		docker.Name():  docker,
		systemd.Name(): systemd,
		k8s.Name():     k8s,
		ecsExec.Name(): ecsExec,
		ec2Exec.Name(): ec2Exec,
		render.Name():  render,
		railway.Name(): railway,
	}
}

func resolveExecutorName(target Target) string {
	if name := strings.ToLower(strings.TrimSpace(target.Executor)); name != "" {
		return name
	}
	if strings.TrimSpace(target.RenderServiceID) != "" {
		return "render"
	}
	if strings.TrimSpace(target.RailwayServiceID) != "" || strings.TrimSpace(target.RailwayDeploymentID) != "" {
		return "railway"
	}
	if strings.TrimSpace(target.ECSCluster) != "" || strings.TrimSpace(target.ECSService) != "" {
		return "aws-ecs"
	}
	if strings.TrimSpace(target.EC2InstanceID) != "" || strings.TrimSpace(target.AutoScalingGroup) != "" {
		return "aws-ec2"
	}
	if strings.TrimSpace(target.K8sNamespace) != "" ||
		strings.TrimSpace(target.K8sName) != "" ||
		strings.TrimSpace(target.K8sKind) != "" {
		return "kubernetes"
	}
	if strings.TrimSpace(target.SystemdUnit) != "" &&
		strings.TrimSpace(target.Container) == "" &&
		strings.TrimSpace(target.ComposeFile) == "" &&
		len(target.ComposeFiles) == 0 {
		return "systemd"
	}
	return "docker"
}
