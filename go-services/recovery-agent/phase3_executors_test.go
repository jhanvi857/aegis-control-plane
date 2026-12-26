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
	"reflect"
	"testing"
	"time"
)

func TestSystemdExecutorRestartsAllowlistedUnit(t *testing.T) {
	runner := &fakeRunner{}
	var exec Executor = SystemdExecutor{}
	if exec.Name() != "systemd" {
		t.Fatalf("expected executor name 'systemd', got %q", exec.Name())
	}
	out, err := exec.Execute(context.Background(), runner, Target{
		Executor:       "systemd",
		SystemdUnit:    "node-c.service",
		AllowedActions: []string{"RESTART"},
	}, Action{Action: "RESTART"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if out == "" {
		t.Fatal("expected non-empty command output")
	}
	if runner.name != "systemctl" || !reflect.DeepEqual(runner.args, []string{"restart", "node-c.service"}) {
		t.Fatalf("unexpected systemctl invocation: %s %v", runner.name, runner.args)
	}

	if _, err := exec.Execute(context.Background(), runner, Target{Executor: "systemd"}, Action{Action: "RESTART"}); err == nil {
		t.Fatal("expected error when systemd_unit is missing from local allowlist")
	}
	if _, err := exec.Execute(context.Background(), runner, Target{Executor: "systemd", SystemdUnit: "node-c.service"}, Action{Action: "SCALE_UP"}); err == nil {
		t.Fatal("expected error for unsupported systemd action SCALE_UP")
	}
}

func TestAgentDispatchesDockerAndSystemdExecutorsWithHMACAndAllowlist(t *testing.T) {
	secret := "phase3-secret"
	action := Action{ID: "plan-systemd", AppID: "app-test", ServiceID: "systemd-svc", Action: "RESTART", State: "DISPATCHED", ExpiresAt: time.Now().UTC().Add(time.Minute), Parameters: map[string]string{}}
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

	runner := &fakeRunner{}
	agent, err := New(Config{
		GatewayURL:    server.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		StateFile:     filepath.Join(t.TempDir(), "state.json"),
		Targets: map[string]Target{
			"systemd-svc": {
				Executor:       "systemd",
				SystemdUnit:    "aegis-demo.service",
				AllowedActions: []string{"RESTART"},
			},
		},
	}, server.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if reportedStatus != "SUCCEEDED" {
		t.Fatalf("expected SUCCEEDED, got %q", reportedStatus)
	}
	if runner.name != "systemctl" || !reflect.DeepEqual(runner.args, []string{"restart", "aegis-demo.service"}) {
		t.Fatalf("unexpected command: %s %v", runner.name, runner.args)
	}
}

type blockingRunner struct{}

func (blockingRunner) Run(ctx context.Context, name string, args ...string) (string, error) {
	<-ctx.Done()
	return "", ctx.Err()
}

func TestAgentEnforcesActionTimeoutOnExecutors(t *testing.T) {
	secret := "phase3-timeout-secret"
	action := Action{ID: "plan-timeout", AppID: "app-test", ServiceID: "docker-svc", Action: "RESTART", State: "DISPATCHED", ExpiresAt: time.Now().UTC().Add(time.Minute), Parameters: map[string]string{}}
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
		ActionTimeout: "50ms",
		StateFile:     filepath.Join(t.TempDir(), "state.json"),
		Targets: map[string]Target{
			"docker-svc": {
				Executor:       "docker",
				Container:      "demo-container",
				AllowedActions: []string{"RESTART"},
			},
		},
	}, server.Client(), blockingRunner{})
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if reportedStatus != "FAILED" {
		t.Fatalf("expected FAILED on timeout, got %q", reportedStatus)
	}
}
