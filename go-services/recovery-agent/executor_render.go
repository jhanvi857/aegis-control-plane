package recoveryagent

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const defaultRenderAPIBase = "https://api.render.com/v1"

// RenderExecutor executes locally allowlisted Render REST API restart and manual scale actions.
// Actions or service types not supported by the Render API (e.g. autoscaling, cron_job, static_site)
// explicitly report "unsupported".
type RenderExecutor struct {
	Client *http.Client
	APIKey string
}

func (RenderExecutor) Name() string {
	return "render"
}

func (e RenderExecutor) Execute(ctx context.Context, _ CommandRunner, target Target, action Action) (string, error) {
	serviceID := strings.TrimSpace(target.RenderServiceID)
	if serviceID == "" {
		return "", errors.New("local allowlist requires render_service_id")
	}
	svcType := strings.ToLower(strings.TrimSpace(target.RenderServiceType))
	if svcType == "cron_job" || svcType == "static_site" {
		return "", fmt.Errorf("unsupported: Render %s does not support remote restart or scaling", svcType)
	}

	act := strings.ToUpper(strings.TrimSpace(action.Action))
	if act == "AUTOSCALE" {
		return "", errors.New("unsupported: Render autoscaling is not supported by the Aegis Render executor")
	}

	apiKey := strings.TrimSpace(e.APIKey)
	if apiKey == "" {
		apiKey = strings.TrimSpace(os.Getenv("RENDER_API_KEY"))
	}
	if apiKey == "" {
		return "", errors.New("RENDER_API_KEY is not configured on the agent")
	}

	base := strings.TrimRight(strings.TrimSpace(target.RenderAPIBase), "/")
	if base == "" {
		base = defaultRenderAPIBase
	}

	var path string
	var bodyBytes []byte
	var summary string

	switch act {
	case "RESTART":
		path = fmt.Sprintf("%s/services/%s/restart", base, serviceID)
		summary = fmt.Sprintf("restarted Render service %s", serviceID)
	case "SCALE", "SCALE_UP":
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		path = fmt.Sprintf("%s/services/%s/scale", base, serviceID)
		bodyBytes, _ = json.Marshal(map[string]int{"numInstances": replicas})
		summary = fmt.Sprintf("scaled Render service %s to %d instances", serviceID, replicas)
	default:
		return "", fmt.Errorf("unsupported: Render action %q is not supported", action.Action)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, path, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+apiKey)
	req.Header.Set("Accept", "application/json")
	if len(bodyBytes) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}

	client := e.Client
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	_ = resp.Body.Close()

	if resp.StatusCode == http.StatusNotImplemented || resp.StatusCode == http.StatusForbidden {
		return "", fmt.Errorf("unsupported: Render API returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("render API returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}
	return summary, nil
}
