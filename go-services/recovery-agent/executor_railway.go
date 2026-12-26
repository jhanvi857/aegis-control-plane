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

const defaultRailwayAPIBase = "https://backboard.railway.app/graphql/v2"

// RailwayExecutor executes locally allowlisted Railway GraphQL v2 restart and scale mutations.
type RailwayExecutor struct {
	Client *http.Client
	Token  string
}

func (RailwayExecutor) Name() string {
	return "railway"
}

func (e RailwayExecutor) Execute(ctx context.Context, _ CommandRunner, target Target, action Action) (string, error) {
	serviceID := strings.TrimSpace(target.RailwayServiceID)
	envID := strings.TrimSpace(target.RailwayEnvironmentID)
	depID := strings.TrimSpace(target.RailwayDeploymentID)

	act := strings.ToUpper(strings.TrimSpace(action.Action))
	var query string
	var variables map[string]interface{}
	var summary string

	switch act {
	case "RESTART":
		if depID != "" {
			query = `mutation deploymentRestart($id: String!) { deploymentRestart(id: $id) }`
			variables = map[string]interface{}{"id": depID}
			summary = fmt.Sprintf("restarted Railway deployment %s", depID)
		} else if serviceID != "" && envID != "" {
			query = `mutation serviceInstanceRedeploy($serviceId: String!, $environmentId: String!) { serviceInstanceRedeploy(serviceId: $serviceId, environmentId: $environmentId) }`
			variables = map[string]interface{}{"serviceId": serviceID, "environmentId": envID}
			summary = fmt.Sprintf("redeployed Railway service %s in environment %s", serviceID, envID)
		} else {
			return "", errors.New("local allowlist requires railway_deployment_id or railway_service_id + railway_environment_id")
		}
	case "SCALE", "SCALE_UP":
		if serviceID == "" || envID == "" {
			return "", errors.New("local allowlist requires railway_service_id and railway_environment_id")
		}
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		query = `mutation serviceInstanceUpdate($serviceId: String!, $environmentId: String!, $input: ServiceInstanceUpdateInput!) { serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: $input) }`
		variables = map[string]interface{}{
			"serviceId":     serviceID,
			"environmentId": envID,
			"input":         map[string]interface{}{"numReplicas": replicas},
		}
		summary = fmt.Sprintf("scaled Railway service %s in environment %s to %d replicas", serviceID, envID, replicas)
	default:
		return "", fmt.Errorf("unsupported: Railway action %q is not supported", action.Action)
	}

	token := strings.TrimSpace(e.Token)
	if token == "" {
		token = strings.TrimSpace(os.Getenv("RAILWAY_API_TOKEN"))
	}
	if token == "" {
		return "", errors.New("RAILWAY_API_TOKEN is not configured on the agent")
	}

	base := strings.TrimSpace(target.RailwayAPIBase)
	if base == "" {
		base = defaultRailwayAPIBase
	}

	bodyBytes, err := json.Marshal(map[string]interface{}{
		"query":     query,
		"variables": variables,
	})
	if err != nil {
		return "", err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base, bytes.NewReader(bodyBytes))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")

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
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("railway API returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	var gqlResp struct {
		Errors []struct {
			Message string `json:"message"`
		} `json:"errors"`
	}
	if err := json.Unmarshal(respBody, &gqlResp); err == nil && len(gqlResp.Errors) > 0 {
		return "", fmt.Errorf("railway GraphQL error: %s", gqlResp.Errors[0].Message)
	}
	return summary, nil
}
