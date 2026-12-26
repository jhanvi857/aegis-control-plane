package routes

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

func TestCommandSuccessAloneNeverMeansRecovered(t *testing.T) {
	prevWin := Safety.GetVerificationWindow()
	Safety.SetVerificationWindow(200 * time.Millisecond)
	defer Safety.SetVerificationWindow(prevWin)
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase4-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	InitState()

	app := &storage.Application{
		ID:   "app-p4-cmd",
		Name: "Phase4 App",
		Services: []storage.ApplicationService{{
			ID: "svc-systemd", Name: "svc-systemd", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-p4-cmd", "act-p4-cmd", "svc-systemd", "RESTART", app.ID, "svc-systemd", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID: queued.ID, PlanID: queued.ID, ActionID: "act-p4-cmd", TargetServiceID: "svc-systemd", Status: "Queued",
	})

	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "systemd-agent",
		APIKeyObj: &storage.APIKey{ID: "key-p4", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	AgentPollHandler(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx))
	claimed, err := store.GetQueuedAction(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}

	body, _ := json.Marshal(map[string]string{
		"action_id":    queued.ID,
		"status":       "SUCCEEDED",
		"logs":         "systemctl restart svc-systemd.service ok",
		"signed_token": queued.SignedToken,
		"claim_token":  claimed.ClaimToken,
	})
	rr := httptest.NewRecorder()
	AgentResultHandler(rr, httptest.NewRequest(http.MethodPost, "/agent/result", bytes.NewReader(body)).WithContext(agentCtx))
	if rr.Code != http.StatusOK {
		t.Fatalf("agent result HTTP %d: %s", rr.Code, rr.Body.String())
	}

	// Immediately after command success, status must NOT be Verified.
	immediate, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if immediate.Status == "Verified" {
		t.Fatalf("command success alone must never mark execution Verified")
	}

	// Without fresh post-action telemetry, verification must NOT mark Verified.
	WaitForRecoveryVerifications()
	final, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if final.Status != "Unverified" {
		t.Fatalf("expected Unverified without fresh telemetry, got %q", final.Status)
	}
}

func TestVerificationSucceedsAcrossConsecutiveFreshHealthyWindowsEvenIfHeldDegraded(t *testing.T) {
	prevWin := Safety.GetVerificationWindow()
	Safety.SetVerificationWindow(2 * time.Second)
	defer Safety.SetVerificationWindow(prevWin)
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase4-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	InitState()

	State.mu.Lock()
	State.Services["svc-docker"] = &Microservice{
		ID:         "svc-docker",
		Name:       "svc-docker",
		Status:     "degraded",
		HeldStatus: "degraded",
		DataStatus: "fresh",
		ErrorRate:  0.25,
		Latency:    650,
	}
	State.mu.Unlock()

	app := &storage.Application{
		ID:   "app-p4-verify",
		Name: "Phase4 Verify App",
		Services: []storage.ApplicationService{{
			ID: "svc-docker", Name: "svc-docker", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-p4-ok", "act-p4-ok", "svc-docker", "RESTART", app.ID, "svc-docker", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID: queued.ID, PlanID: queued.ID, ActionID: "act-p4-ok", TargetServiceID: "svc-docker", Status: "Queued",
	})

	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "docker-agent",
		APIKeyObj: &storage.APIKey{ID: "key-p4-ok", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	AgentPollHandler(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx))
	claimed, err := store.GetQueuedAction(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}

	body, _ := json.Marshal(map[string]string{
		"action_id":    queued.ID,
		"status":       "SUCCEEDED",
		"logs":         "docker restart svc-docker ok",
		"signed_token": queued.SignedToken,
		"claim_token":  claimed.ClaimToken,
	})
	rr := httptest.NewRecorder()
	AgentResultHandler(rr, httptest.NewRequest(http.MethodPost, "/agent/result", bytes.NewReader(body)).WithContext(agentCtx))
	if rr.Code != http.StatusOK {
		t.Fatalf("agent result HTTP %d: %s", rr.Code, rr.Body.String())
	}

	// Feed 3 consecutive fresh healthy windows while HeldStatus is still "degraded".
	base := time.Now().Add(10 * time.Second)
	for i := 0; i < 3; i++ {
		now := base.Add(time.Duration(i*10) * time.Second)
		State.mu.Lock()
		svc := State.Services["svc-docker"]
		svc.Status = "degraded" // held by holdStatus
		svc.DataStatus = "fresh"
		svc.ErrorRate = 0.0
		svc.Latency = 15.0
		svc.CPU = 25.0
		svc.LastIngestTime = now
		svc.ObservedSignals = []string{"error_rate", "latency", "cpu"}
		svc.SignalLastSeen = map[string]time.Time{"error_rate": now, "latency": now, "cpu": now}
		State.mu.Unlock()
		time.Sleep(150 * time.Millisecond)
	}

	WaitForRecoveryVerifications()
	final, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if final.Status != "Verified" {
		t.Fatalf("expected Verified after 3 consecutive fresh healthy windows, got %q", final.Status)
	}
}
