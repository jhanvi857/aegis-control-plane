package recoveryagent

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

// DockerExecutor runs locally allowlisted Docker container and Compose actions.
type DockerExecutor struct{}

func (DockerExecutor) Name() string {
	return "docker"
}

func (DockerExecutor) Execute(ctx context.Context, runner CommandRunner, target Target, action Action) (string, error) {
	if runner == nil {
		return "", errors.New("Docker command runner is not configured")
	}
	switch strings.ToUpper(strings.TrimSpace(action.Action)) {
	case "RESTART":
		if target.Container == "" {
			return "", errors.New("local allowlist has no Docker container")
		}
		return runner.Run(ctx, "docker", "restart", target.Container)
	case "SCALE", "SCALE_UP":
		composeFiles := target.ComposeFiles
		if len(composeFiles) == 0 && target.ComposeFile != "" {
			composeFiles = []string{target.ComposeFile}
		}
		if len(composeFiles) == 0 || target.ComposeService == "" {
			return "", errors.New("local allowlist has no Compose file/service")
		}
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		args := []string{"compose"}
		for _, profile := range target.ComposeProfiles {
			args = append(args, "--profile", profile)
		}
		for _, composeFile := range composeFiles {
			args = append(args, "-f", composeFile)
		}
		if target.ComposeProject != "" {
			args = append(args, "-p", target.ComposeProject)
		}
		args = append(args, "up", "-d", "--no-deps", "--scale", target.ComposeService+"="+fmt.Sprint(replicas), target.ComposeService)
		return runner.Run(ctx, "docker", args...)
	default:
		return "", fmt.Errorf("unsupported Docker action %q", action.Action)
	}
}

// ExecuteDockerAction preserves direct callers using the Docker executor.
func ExecuteDockerAction(ctx context.Context, runner CommandRunner, target Target, action Action) (string, error) {
	return DockerExecutor{}.Execute(ctx, runner, target, action)
}
