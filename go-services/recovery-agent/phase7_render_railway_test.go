package recoveryagent

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestRenderExecutorRestartScaleAndUnsupported(t *testing.T) {
	t.Setenv("RENDER_API_KEY", "rnd_test_secret")

	var lastPath, lastAuth string
	var lastBody map[string]interface{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastPath = r.URL.Path
		lastAuth = r.Header.Get("Authorization")
		raw, _ := io.ReadAll(r.Body)
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &lastBody)
		}
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"dep-1"}`))
	}))
	defer server.Close()

	exec := RenderExecutor{Client: server.Client()}
	if exec.Name() != "render" {
		t.Fatalf("expected executor name render, got %q", exec.Name())
	}

	target := Target{
		Executor:          "render",
		RenderServiceID:   "srv-123",
		RenderServiceType: "web_service",
		RenderAPIBase:     server.URL,
		AllowedActions:    []string{"RESTART", "SCALE"},
		MinReplicas:       1,
		MaxReplicas:       4,
	}

	out, err := exec.Execute(context.Background(), nil, target, Action{Action: "RESTART"})
	if err != nil {
		t.Fatalf("render restart error: %v", err)
	}
	if lastPath != "/services/srv-123/restart" || lastAuth != "Bearer rnd_test_secret" || !strings.Contains(out, "srv-123") {
		t.Fatalf("unexpected restart request: path=%q auth=%q out=%q", lastPath, lastAuth, out)
	}

	out, err = exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "3"}})
	if err != nil {
		t.Fatalf("render scale error: %v", err)
	}
	if lastPath != "/services/srv-123/scale" || lastBody["numInstances"] != float64(3) || !strings.Contains(out, "3") {
		t.Fatalf("unexpected scale request: path=%q body=%v out=%q", lastPath, lastBody, out)
	}

	// Render autoscaling must report "unsupported"
	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "AUTOSCALE"}); err == nil || !strings.Contains(strings.ToLower(err.Error()), "unsupported") {
		t.Fatalf("expected unsupported error for Render AUTOSCALE, got %v", err)
	}

	// Render cron_job restart/scale must report "unsupported"
	cronTarget := target
	cronTarget.RenderServiceType = "cron_job"
	if _, err := exec.Execute(context.Background(), nil, cronTarget, Action{Action: "RESTART"}); err == nil || !strings.Contains(strings.ToLower(err.Error()), "unsupported") {
		t.Fatalf("expected unsupported error for Render cron_job RESTART, got %v", err)
	}

	// Out-of-bounds replicas must be rejected
	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "9"}}); err == nil {
		t.Fatal("expected error when replicas exceeds MaxReplicas")
	}
}

func TestRailwayExecutorRestartScaleAndUnsupported(t *testing.T) {
	t.Setenv("RAILWAY_API_TOKEN", "rw_test_secret")

	var lastAuth string
	var lastQuery string
	var lastVars map[string]interface{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		lastAuth = r.Header.Get("Authorization")
		var payload struct {
			Query     string                 `json:"query"`
			Variables map[string]interface{} `json:"variables"`
		}
		_ = json.NewDecoder(r.Body).Decode(&payload)
		lastQuery = payload.Query
		lastVars = payload.Variables
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"data":{"ok":true}}`))
	}))
	defer server.Close()

	exec := RailwayExecutor{Client: server.Client()}
	if exec.Name() != "railway" {
		t.Fatalf("expected executor name railway, got %q", exec.Name())
	}

	target := Target{
		Executor:             "railway",
		RailwayServiceID:     "svc-rw-1",
		RailwayEnvironmentID: "env-prod",
		RailwayAPIBase:       server.URL,
		AllowedActions:       []string{"RESTART", "SCALE"},
		MinReplicas:          1,
		MaxReplicas:          5,
	}

	// Redeploy when deployment ID is not pinned
	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "RESTART"}); err != nil {
		t.Fatalf("railway serviceInstanceRedeploy error: %v", err)
	}
	if lastAuth != "Bearer rw_test_secret" || !strings.Contains(lastQuery, "serviceInstanceRedeploy") {
		t.Fatalf("unexpected railway restart request: auth=%q query=%q", lastAuth, lastQuery)
	}

	// deploymentRestart when deployment ID is pinned
	depTarget := target
	depTarget.RailwayDeploymentID = "dep-rw-99"
	if _, err := exec.Execute(context.Background(), nil, depTarget, Action{Action: "RESTART"}); err != nil {
		t.Fatalf("railway deploymentRestart error: %v", err)
	}
	if !strings.Contains(lastQuery, "deploymentRestart") || lastVars["id"] != "dep-rw-99" {
		t.Fatalf("expected deploymentRestart for dep-rw-99, got query=%q vars=%v", lastQuery, lastVars)
	}

	// Scale via serviceInstanceUpdate
	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "4"}}); err != nil {
		t.Fatalf("railway scale error: %v", err)
	}
	inputMap, _ := lastVars["input"].(map[string]interface{})
	if !strings.Contains(lastQuery, "serviceInstanceUpdate") || inputMap["numReplicas"] != float64(4) {
		t.Fatalf("expected serviceInstanceUpdate numReplicas=4, got query=%q vars=%v", lastQuery, lastVars)
	}

	// Unsupported action
	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "AUTOSCALE"}); err == nil || !strings.Contains(strings.ToLower(err.Error()), "unsupported") {
		t.Fatalf("expected unsupported error for Railway AUTOSCALE, got %v", err)
	}
}

func TestAgentDispatchesRenderAndRailwayExecutors(t *testing.T) {
	t.Setenv("RENDER_API_KEY", "rnd_agent_secret")
	renderServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	}))
	defer renderServer.Close()

	secret := "phase7-render-secret"
	action := Action{
		ID:         "plan-rnd-1",
		AppID:      "app-p7",
		ServiceID:  "rnd-web",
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
	gw := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
	defer gw.Close()

	agent, err := New(Config{
		GatewayURL:    gw.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		ActionTimeout: "2s",
		StateFile:     filepath.Join(t.TempDir(), "state.json"),
		Targets: map[string]Target{
			"rnd-web": {
				Executor:          "render",
				RenderServiceID:   "srv-123",
				RenderServiceType: "web_service",
				RenderAPIBase:     renderServer.URL,
				AllowedActions:    []string{"RESTART"},
			},
		},
	}, gw.Client(), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if reportedStatus != "SUCCEEDED" {
		t.Fatalf("expected SUCCEEDED, got %q", reportedStatus)
	}
}
