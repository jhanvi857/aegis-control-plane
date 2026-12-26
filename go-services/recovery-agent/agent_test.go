package recoveryagent

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
)

type fakeRunner struct {
	name  string
	args  []string
	calls int
}

func (f *fakeRunner) Run(_ context.Context, name string, args ...string) (string, error) {
	f.name, f.args, f.calls = name, append([]string(nil), args...), f.calls+1
	return "fake docker accepted", nil
}

func TestVerifySignatureAndParameterIntegrity(t *testing.T) {
	action := signedAction("test-secret")
	if !VerifySignature(action, "test-secret") {
		t.Fatal("valid action signature was rejected")
	}
	action.Parameters["replicas"] = "9"
	if VerifySignature(action, "test-secret") {
		t.Fatal("modified execution parameters passed signature verification")
	}
}

func TestExecuteDockerRestartUsesAllowlistedContainer(t *testing.T) {
	runner := &fakeRunner{}
	_, err := ExecuteDockerAction(context.Background(), runner, Target{Container: "allowed-container"}, Action{Action: "RESTART"})
	if err != nil {
		t.Fatal(err)
	}
	if runner.name != "docker" || !reflect.DeepEqual(runner.args, []string{"restart", "allowed-container"}) {
		t.Fatalf("unexpected command: %s %v", runner.name, runner.args)
	}
}

func TestExecuteDockerScaleUsesConfiguredComposeAndBounds(t *testing.T) {
	runner := &fakeRunner{}
	target := Target{ComposeFiles: []string{"base.yml", "override.yml"}, ComposeProject: "isolated", ComposeProfiles: []string{"demo"}, ComposeService: "worker", MinReplicas: 1, MaxReplicas: 4}
	_, err := ExecuteDockerAction(context.Background(), runner, target, Action{Action: "SCALE_UP", Parameters: map[string]string{"replicas": "3"}})
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"compose", "--profile", "demo", "-f", "base.yml", "-f", "override.yml", "-p", "isolated", "up", "-d", "--no-deps", "--scale", "worker=3", "worker"}
	if !reflect.DeepEqual(runner.args, want) {
		t.Fatalf("command args = %#v, want %#v", runner.args, want)
	}
	if _, err := ExecuteDockerAction(context.Background(), runner, target, Action{Action: "SCALE_UP", Parameters: map[string]string{"replicas": "5"}}); err == nil {
		t.Fatal("scale beyond local maximum should be rejected")
	}
}

func TestPollOnceReportsAndIgnoresDuplicateActionID(t *testing.T) {
	secret := "agent-shared-secret"
	action := signedAction(secret)
	action.State = "DISPATCHED"
	var reports int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-API-Key") != "app-key" {
			http.Error(w, "bad key", http.StatusUnauthorized)
			return
		}
		switch r.URL.Path {
		case "/agent/poll":
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/result":
			var result resultPayload
			if err := json.NewDecoder(r.Body).Decode(&result); err != nil {
				t.Errorf("decode result: %v", err)
			}
			if result.ActionID != action.ID || result.Status != "SUCCEEDED" || result.SignedToken != action.SignedToken {
				t.Errorf("unexpected result payload: %#v", result)
			}
			reports++
			w.WriteHeader(http.StatusOK)
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	statePath := filepath.Join(t.TempDir(), "agent-state.json")
	runner := &fakeRunner{}
	agent, err := New(Config{GatewayURL: server.URL, APIKey: "app-key", AppID: action.AppID, SigningSecret: secret, StateFile: statePath, Targets: map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}}}, server.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if runner.calls != 1 || reports != 1 {
		t.Fatalf("duplicate was rerun or re-reported: command calls=%d reports=%d", runner.calls, reports)
	}
	if _, err := os.Stat(statePath); err != nil {
		t.Fatalf("dedup state was not persisted: %v", err)
	}
}

func TestLocalAllowlistRejectsActionAndReportsFailure(t *testing.T) {
	secret := "agent-shared-secret"
	action := signedAction(secret)
	action.State = "DISPATCHED"
	var gotStatus string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/agent/poll" {
			_ = json.NewEncoder(w).Encode([]Action{action})
			return
		}
		var result resultPayload
		_ = json.NewDecoder(r.Body).Decode(&result)
		gotStatus = result.Status
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	runner := &fakeRunner{}
	agent, err := New(Config{GatewayURL: server.URL, APIKey: "app-key", AppID: action.AppID, SigningSecret: secret, StateFile: filepath.Join(t.TempDir(), "state.json"), Targets: map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"FLUSH_CACHE"}}}}, server.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatal(err)
	}
	if runner.calls != 0 || gotStatus != "FAILED" {
		t.Fatalf("allowlist was not enforced: calls=%d result=%s", runner.calls, gotStatus)
	}
}

func TestInvalidSignatureIsIgnoredWithoutExecution(t *testing.T) {
	action := signedAction("server-secret")
	action.State = "DISPATCHED"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode([]Action{action})
	}))
	defer server.Close()
	runner := &fakeRunner{}
	agent, err := New(Config{GatewayURL: server.URL, APIKey: "app-key", AppID: action.AppID, SigningSecret: "wrong-secret", StateFile: filepath.Join(t.TempDir(), "state.json"), Targets: map[string]Target{"demo": {Container: "demo-container", AllowedActions: []string{"RESTART"}}}}, server.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err == nil || !strings.Contains(err.Error(), "signature") {
		t.Fatalf("expected signature error, got %v", err)
	}
	if runner.calls != 0 {
		t.Fatal("invalid signed action reached Docker")
	}
}

func signedAction(secret string) Action {
	leaseExpiry := time.Now().UTC().Add(time.Minute)
	action := Action{ID: "plan-test", AppID: "app-test", ServiceID: "demo", Action: "RESTART", ExpiresAt: time.Now().UTC().Add(time.Minute), LeaseExpiresAt: &leaseExpiry, ClaimToken: "test-claim", Parameters: map[string]string{}}
	parameters, _ := json.Marshal(action.Parameters)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(action.ID + "|" + action.AppID + "|" + action.ServiceID + "|" + action.Action + "|" + action.ExpiresAt.UTC().Truncate(time.Microsecond).Format(time.RFC3339Nano) + "|" + string(parameters)))
	action.SignedToken = hex.EncodeToString(mac.Sum(nil))
	return action
}

func testLeasedAction(action Action) Action {
	leaseExpiry := time.Now().UTC().Add(time.Minute)
	action.LeaseExpiresAt = &leaseExpiry
	action.ClaimToken = "test-claim"
	return action
}
