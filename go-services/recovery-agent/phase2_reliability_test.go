package recoveryagent

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"
)

func TestCrashMidActionReportsUnknownAndNeverAutoReplays(t *testing.T) {
	secret := "agent-shared-secret"
	action := signedAction(secret)
	action.State = "DISPATCHED"

	var reportedStatus string
	var reports int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/agent/poll":
			if r.Header.Get("X-Agent-ID") == "" {
				t.Errorf("expected non-empty X-Agent-ID header")
			}
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/result":
			var res resultPayload
			if err := json.NewDecoder(r.Body).Decode(&res); err != nil {
				t.Fatal(err)
			}
			reportedStatus = res.Status
			reports++
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	statePath := filepath.Join(t.TempDir(), "agent-state.json")
	crashedState := stateFile{
		Actions: map[string]storedResult{
			action.ID: {Started: true, Status: "", Reported: false},
		},
	}
	raw, _ := json.Marshal(crashedState)
	if err := os.WriteFile(statePath, raw, 0o600); err != nil {
		t.Fatal(err)
	}

	runner := &fakeRunner{}
	agent, err := New(Config{
		GatewayURL:    server.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		StateFile:     statePath,
		Targets:       map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}},
	}, server.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}

	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if runner.calls != 0 {
		t.Fatalf("crashed mid-action must NEVER auto-replay, got %d runner calls", runner.calls)
	}
	if reports != 1 || reportedStatus != "UNKNOWN" {
		t.Fatalf("expected 1 UNKNOWN report, got reports=%d status=%q", reports, reportedStatus)
	}

	// Subsequent poll must not re-report or re-run
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("second PollOnce error: %v", err)
	}
	if runner.calls != 0 || reports != 1 {
		t.Fatalf("expected no re-run or re-report, got calls=%d reports=%d", runner.calls, reports)
	}
}

func TestAgentDoesNotDiscardResultOn409(t *testing.T) {
	secret := "agent-shared-secret"
	action := signedAction(secret)
	action.State = "DISPATCHED"

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/agent/poll":
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/result":
			http.Error(w, `{"error":"lease expired"}`, http.StatusConflict)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	statePath := filepath.Join(t.TempDir(), "agent-state.json")
	agent, err := New(Config{
		GatewayURL:    server.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		StateFile:     statePath,
		Targets:       map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}},
	}, server.Client(), &fakeRunner{})
	if err != nil {
		t.Fatal(err)
	}

	if err := agent.PollOnce(context.Background()); err == nil {
		t.Fatal("expected PollOnce to return error on 409 Conflict instead of discarding result")
	}
	if agent.state.Actions[action.ID].Reported {
		t.Fatal("expected Reported=false when gateway returns 409 Conflict")
	}
}

type slowRunner struct {
	delay time.Duration
}

func (s *slowRunner) Run(ctx context.Context, name string, args ...string) (string, error) {
	select {
	case <-time.After(s.delay):
		return "ok", nil
	case <-ctx.Done():
		return "", ctx.Err()
	}
}

func TestAgentHeartbeatRunsDuringLongAction(t *testing.T) {
	secret := "agent-shared-secret"
	action := signedAction(secret)
	action.State = "DISPATCHED"

	var heartbeats atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/agent/poll":
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/heartbeat":
			heartbeats.Add(1)
			w.WriteHeader(http.StatusOK)
		case "/agent/result":
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	statePath := filepath.Join(t.TempDir(), "agent-state.json")
	agent, err := New(Config{
		GatewayURL:        server.URL,
		APIKey:            "app-key",
		AppID:             action.AppID,
		SigningSecret:     secret,
		HeartbeatInterval: "15ms",
		StateFile:         statePath,
		Targets:           map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}},
	}, server.Client(), &slowRunner{delay: 75 * time.Millisecond})
	if err != nil {
		t.Fatal(err)
	}

	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if heartbeats.Load() < 1 {
		t.Fatalf("expected at least 1 heartbeat during action execution, got %d", heartbeats.Load())
	}
}

func TestRemoteAgentRequiresTLS(t *testing.T) {
	statePath := filepath.Join(t.TempDir(), "state.json")
	_, err := New(Config{
		GatewayURL:    "http://gateway.example.com:8000",
		APIKey:        "app-key",
		AppID:         "app-1",
		SigningSecret: "secret",
		StateFile:     statePath,
		Targets:       map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}},
	}, nil, &fakeRunner{})
	if err == nil {
		t.Fatal("expected remote http:// gateway_url without TLS to be rejected")
	}

	// https:// remote URL is accepted
	_, err = New(Config{
		GatewayURL:    "https://gateway.example.com:8000",
		APIKey:        "app-key",
		AppID:         "app-1",
		SigningSecret: "secret",
		StateFile:     statePath,
		Targets:       map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}},
	}, nil, &fakeRunner{})
	if err != nil {
		t.Fatalf("expected https:// gateway_url to be accepted, got %v", err)
	}
}
