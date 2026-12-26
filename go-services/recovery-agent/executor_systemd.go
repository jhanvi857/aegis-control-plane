package recoveryagent

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

// SystemdExecutor runs locally allowlisted systemd unit actions via systemctl.
type SystemdExecutor struct{}

func (SystemdExecutor) Name() string {
	return "systemd"
}

func (SystemdExecutor) Execute(ctx context.Context, runner CommandRunner, target Target, action Action) (string, error) {
	if runner == nil {
		return "", errors.New("systemd command runner is not configured")
	}
	unit := strings.TrimSpace(target.SystemdUnit)
	if unit == "" || strings.ContainsAny(unit, " \t\r\n/\\") {
		return "", errors.New("local allowlist has no valid systemd_unit")
	}
	switch strings.ToUpper(strings.TrimSpace(action.Action)) {
	case "RESTART":
		return runner.Run(ctx, "systemctl", "restart", unit)
	default:
		return "", fmt.Errorf("unsupported systemd action %q", action.Action)
	}
}
