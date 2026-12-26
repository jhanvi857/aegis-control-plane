package routes

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
	"github.com/gorilla/mux"
)

func TestConcurrentAgentPollClaimsAtomicallyWithLeaseAndUniqueKey(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	t.Setenv("AEGIS_AGENT_LEASE_SEC", "30")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID:   "app-phase2",
		Name: "Phase2 App",
		Services: []storage.ApplicationService{{
			ID:             "svc-a",
			Name:           "svc-a",
			Mode:           "execute",
			AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-1", "act-1", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}

	ctxAgent1 := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-1",
		APIKeyObj: &storage.APIKey{ID: "key-1", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	ctxAgent2 := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-2",
		APIKeyObj: &storage.APIKey{ID: "key-2", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})

	var wg sync.WaitGroup
	results := make([][]storage.QueuedAction, 2)
	for i, ctx := range []context.Context{ctxAgent1, ctxAgent2} {
		wg.Add(1)
		go func(idx int, c context.Context) {
			defer wg.Done()
			req := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(c)
			req.Header.Set("X-Agent-ID", "agent-host-"+string(rune('1'+idx)))
			rr := httptest.NewRecorder()
			AgentPollHandler(rr, req)
			if rr.Code != http.StatusOK {
				t.Errorf("agent %d poll HTTP %d: %s", idx, rr.Code, rr.Body.String())
				return
			}
			_ = json.Unmarshal(rr.Body.Bytes(), &results[idx])
		}(i, ctx)
	}
	wg.Wait()

	totalClaimed := len(results[0]) + len(results[1])
	if totalClaimed != 1 {
		t.Fatalf("expected exactly 1 atomic claim across 2 concurrent agents, got %d (a1=%d, a2=%d)", totalClaimed, len(results[0]), len(results[1]))
	}
	var claimed storage.QueuedAction
	if len(results[0]) == 1 {
		claimed = results[0][0]
	} else {
		claimed = results[1][0]
	}
	if claimed.ID != queued.ID || claimed.ClaimedBy == "" || claimed.ClaimToken == "" || claimed.LeaseExpiresAt == nil || !claimed.LeaseExpiresAt.After(time.Now()) {
		t.Fatalf("claimed action missing lease or unique agent key: %#v", claimed)
	}
}

func TestAgentResultReportingIsIdempotentNo409Loop(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID:   "app-idem",
		Name: "Idem App",
		Services: []storage.ApplicationService{{
			ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-idem", "act-idem", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-idem",
		APIKeyObj: &storage.APIKey{ID: "key-idem", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})

	pollReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx)
	pollRR := httptest.NewRecorder()
	AgentPollHandler(pollRR, pollReq)
	if pollRR.Code != http.StatusOK {
		t.Fatalf("poll HTTP %d", pollRR.Code)
	}

	claimed, _ := store.GetQueuedAction(context.Background(), queued.ID)
	body, _ := json.Marshal(map[string]string{"action_id": queued.ID, "status": "SUCCEEDED", "signed_token": queued.SignedToken, "claim_token": claimed.ClaimToken})
	for attempt := 1; attempt <= 2; attempt++ {
		req := httptest.NewRequest(http.MethodPost, "/agent/result", bytes.NewReader(body)).WithContext(agentCtx)
		rr := httptest.NewRecorder()
		AgentResultHandler(rr, req)
		if rr.Code != http.StatusOK {
			t.Fatalf("attempt %d: expected 200 OK (idempotent), got %d: %s", attempt, rr.Code, rr.Body.String())
		}
	}
}

func TestAgentResultAcceptsUnknownForReconciliation(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID:   "app-unk",
		Name: "Unk App",
		Services: []storage.ApplicationService{{
			ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-unk", "act-unk", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID: queued.ID, PlanID: queued.ID, ActionID: "act-unk", TargetServiceID: "svc-a", Status: "Queued",
	})
	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-unk",
		APIKeyObj: &storage.APIKey{ID: "key-unk", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})

	pollReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx)
	AgentPollHandler(httptest.NewRecorder(), pollReq)
	claimed, _ := store.GetQueuedAction(context.Background(), queued.ID)

	body, _ := json.Marshal(map[string]string{
		"action_id":    queued.ID,
		"status":       "UNKNOWN",
		"logs":         "agent crashed mid-action",
		"signed_token": queued.SignedToken,
		"claim_token":  claimed.ClaimToken,
	})
	req := httptest.NewRequest(http.MethodPost, "/agent/result", bytes.NewReader(body)).WithContext(agentCtx)
	rr := httptest.NewRecorder()
	AgentResultHandler(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK for UNKNOWN result, got %d: %s", rr.Code, rr.Body.String())
	}
	exec, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if exec.Status != "Unknown" {
		t.Fatalf("expected execution status Unknown, got %q", exec.Status)
	}
}

func TestAgentPollClaimsOnlyOneActionAtATime(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	t.Setenv("AEGIS_AGENT_LEASE_SEC", "120")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID:   "app-one-at-a-time",
		Name: "One At A Time App",
		Services: []storage.ApplicationService{{
			ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	if _, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-1", "act-1", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-2", "act-2", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil); err != nil {
		t.Fatal(err)
	}

	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-1",
		APIKeyObj: &storage.APIKey{ID: "key-1", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	req := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx)
	req.Header.Set("X-Agent-ID", "agent-host-1")
	rr := httptest.NewRecorder()
	AgentPollHandler(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("poll HTTP %d: %s", rr.Code, rr.Body.String())
	}
	var claimed []storage.QueuedAction
	if err := json.Unmarshal(rr.Body.Bytes(), &claimed); err != nil {
		t.Fatal(err)
	}
	if len(claimed) != 1 {
		t.Fatalf("expected exactly 1 claimed action per poll, got %d", len(claimed))
	}
}

func TestExpiredLeaseNeverReDispatchedToAnotherAgent(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID:   "app-no-rerun",
		Name: "No Rerun App",
		Services: []storage.ApplicationService{{
			ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
	}
	if err := store.CreateApplication(context.Background(), app); err != nil {
		t.Fatal(err)
	}
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-nr", "act-nr", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}

	// Agent 1 claims with a short lease that then expires
	dispatched, err := store.ClaimQueuedActions(context.Background(), app.ID, "key-1:agent-1", 1*time.Millisecond)
	if err != nil || len(dispatched) != 1 {
		t.Fatalf("expected 1 claim, got %d err=%v", len(dispatched), err)
	}
	time.Sleep(10 * time.Millisecond)

	// Agent 2 polls: must NEVER re-claim/re-run the started action
	agent2Ctx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-2",
		APIKeyObj: &storage.APIKey{ID: "key-2", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	req := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agent2Ctx)
	req.Header.Set("X-Agent-ID", "agent-2")
	rr := httptest.NewRecorder()
	AgentPollHandler(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("poll HTTP %d", rr.Code)
	}
	var claimedBy2 []storage.QueuedAction
	_ = json.Unmarshal(rr.Body.Bytes(), &claimedBy2)
	if len(claimedBy2) != 0 {
		t.Fatalf("expected 0 actions for agent 2 after agent 1 started action, got %d", len(claimedBy2))
	}
	got, err := store.GetQueuedAction(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.State != "UNKNOWN" {
		t.Fatalf("expected expired started action to transition to UNKNOWN, got %q", got.State)
	}
}

func TestAgentHeartbeatRenewsLease(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	t.Setenv("AEGIS_AGENT_LEASE_SEC", "120")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	app := &storage.Application{
		ID: "app-hb", Name: "HB App",
		Services: []storage.ApplicationService{{ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"}}},
	}
	_ = store.CreateApplication(context.Background(), app)
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-hb", "act-hb", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	agentCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey:  true,
		Email:     "agent-hb",
		APIKeyObj: &storage.APIKey{ID: "key-hb", AppID: app.ID, Scopes: "agent:poll,agent:result"},
	})
	pollReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(agentCtx)
	pollReq.Header.Set("X-Agent-ID", "agent-1")
	AgentPollHandler(httptest.NewRecorder(), pollReq)
	claimed, _ := store.GetQueuedAction(context.Background(), queued.ID)
	firstExp := *claimed.LeaseExpiresAt

	time.Sleep(15 * time.Millisecond)
	hbBody, _ := json.Marshal(map[string]string{"action_id": queued.ID, "claim_token": claimed.ClaimToken})
	hbReq := httptest.NewRequest(http.MethodPost, "/agent/heartbeat", bytes.NewReader(hbBody)).WithContext(agentCtx)
	hbReq.Header.Set("X-Agent-ID", "agent-1")
	hbRR := httptest.NewRecorder()
	AgentHeartbeatHandler(hbRR, hbReq)
	if hbRR.Code != http.StatusOK {
		t.Fatalf("expected 200 OK from heartbeat, got %d: %s", hbRR.Code, hbRR.Body.String())
	}
	renewed, _ := store.GetQueuedAction(context.Background(), queued.ID)
	if !renewed.LeaseExpiresAt.After(firstExp) {
		t.Fatalf("expected lease_expires_at to advance: first=%v renewed=%v", firstExp, renewed.LeaseExpiresAt)
	}

	// Wrong claim token must fail with 409
	badBody, _ := json.Marshal(map[string]string{"action_id": queued.ID, "claim_token": "wrong-token"})
	badReq := httptest.NewRequest(http.MethodPost, "/agent/heartbeat", bytes.NewReader(badBody)).WithContext(agentCtx)
	badReq.Header.Set("X-Agent-ID", "agent-1")
	badRR := httptest.NewRecorder()
	AgentHeartbeatHandler(badRR, badReq)
	if badRR.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict for wrong claim_token, got %d", badRR.Code)
	}
}

func TestPerAgentCredentialsAndSigningKeyBinding(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "global-fallback-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	ownerCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		ActorID: "op-1", Email: "op@example.com", Role: storage.RoleOperator,
	})
	app := &storage.Application{
		ID: "app-per-agent", Name: "Per-Agent App", CreatedBy: "op-1",
		Services: []storage.ApplicationService{{ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"}}},
	}
	_ = store.CreateApplication(context.Background(), app)

	router := mux.NewRouter()
	router.HandleFunc("/api/apps/{id}/agents", CreateApplicationAgentHandler).Methods(http.MethodPost)

	createAgent := func(agentID string) (apiKey, signingSecret, keyID string) {
		body, _ := json.Marshal(map[string]string{"agent_id": agentID})
		req := httptest.NewRequest(http.MethodPost, "/api/apps/"+app.ID+"/agents", bytes.NewReader(body)).WithContext(ownerCtx)
		rr := httptest.NewRecorder()
		router.ServeHTTP(rr, req)
		if rr.Code != http.StatusCreated {
			t.Fatalf("create agent %s HTTP %d: %s", agentID, rr.Code, rr.Body.String())
		}
		var out map[string]string
		_ = json.Unmarshal(rr.Body.Bytes(), &out)
		return out["api_key"], out["signing_secret"], out["key_id"]
	}

	rawKey1, secret1, keyID1 := createAgent("agent-alpha")
	_, secret2, _ := createAgent("agent-beta")
	if secret1 == "" || secret2 == "" || secret1 == secret2 {
		t.Fatalf("expected distinct per-agent signing secrets")
	}

	k1, err := store.GetAPIKeyByHash(context.Background(), storage.HashSessionToken(rawKey1))
	if err != nil {
		t.Fatalf("GetAPIKeyByHash: %v", err)
	}
	if k1.ID != keyID1 || k1.AgentID != "agent-alpha" || k1.SigningSecret != secret1 {
		t.Fatalf("unexpected persisted per-agent key: %+v", k1)
	}

	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-pa", "act-pa", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}

	// Spoofing X-Agent-ID with agent-alpha's key must be rejected with 403
	spoofCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		IsAPIKey: true, Email: "agent-alpha", APIKeyObj: k1,
	})
	spoofReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(spoofCtx)
	spoofReq.Header.Set("X-Agent-ID", "agent-beta")
	spoofRR := httptest.NewRecorder()
	AgentPollHandler(spoofRR, spoofReq)
	if spoofRR.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when X-Agent-ID does not match bound key, got %d", spoofRR.Code)
	}

	// Legitimate poll by agent-alpha binds signature to secret1
	pollReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil).WithContext(spoofCtx)
	pollReq.Header.Set("X-Agent-ID", "agent-alpha")
	pollRR := httptest.NewRecorder()
	AgentPollHandler(pollRR, pollReq)
	if pollRR.Code != http.StatusOK {
		t.Fatalf("poll HTTP %d: %s", pollRR.Code, pollRR.Body.String())
	}
	var claimed []storage.QueuedAction
	_ = json.Unmarshal(pollRR.Body.Bytes(), &claimed)
	if len(claimed) != 1 || claimed[0].SignedToken != actionSignatureWithSecret(queued, secret1) {
		t.Fatalf("expected dispatched action signed with agent-alpha's per-agent secret")
	}
}

func TestOperatorResolveUnknownWithAuditLog(t *testing.T) {
	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase2-secret")
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	ownerCtx := context.WithValue(context.Background(), CallerCtxKey, &storage.CallerContext{
		ActorID: "op-1", Email: "op@example.com", Role: storage.RoleOperator,
	})
	app := &storage.Application{
		ID: "app-res", Name: "Resolve App", CreatedBy: "op-1",
		Services: []storage.ApplicationService{{ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"}}},
	}
	_ = store.CreateApplication(context.Background(), app)
	queued, err := QueueApprovedRecoveryAction(context.Background(), store, "plan-res", "act-res", "svc-a", "RESTART", app.ID, "svc-a", "op@example.com", nil)
	if err != nil {
		t.Fatal(err)
	}
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID: queued.ID, PlanID: queued.ID, ActionID: "act-res", TargetServiceID: "svc-a", Status: "Unknown",
	})
	_ = store.UpdateQueuedAction(context.Background(), &storage.QueuedAction{ID: queued.ID, State: "UNKNOWN", ResultLogs: "lease expired"})

	router := mux.NewRouter()
	router.HandleFunc("/api/apps/{id}/actions/{action}/resolve", ResolveApplicationActionHandler).Methods(http.MethodPost)

	body, _ := json.Marshal(map[string]string{"status": "FAILED", "reason": "verified container did not restart"})
	req := httptest.NewRequest(http.MethodPost, "/api/apps/"+app.ID+"/actions/"+queued.ID+"/resolve", bytes.NewReader(body)).WithContext(ownerCtx)
	rr := httptest.NewRecorder()
	router.ServeHTTP(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 OK from resolve, got %d: %s", rr.Code, rr.Body.String())
	}
	got, _ := store.GetQueuedAction(context.Background(), queued.ID)
	if got.State != "FAILED" {
		t.Fatalf("expected FAILED after resolve, got %q", got.State)
	}
	exec, _ := store.GetRecoveryExecution(context.Background(), queued.ID)
	if exec.Status != "AgentFailed" {
		t.Fatalf("expected execution status AgentFailed, got %q", exec.Status)
	}
	logs, _ := store.ListAuditLogs(context.Background(), 20)
	foundAudit := false
	for _, entry := range logs {
		if entry.Action == "application.action.resolve" && entry.ActorEmail == "op@example.com" {
			foundAudit = true
			break
		}
	}
	if !foundAudit {
		t.Fatalf("expected audit log entry for application.action.resolve")
	}

	// Resolving again must return 409 Conflict (conditional state update)
	req2 := httptest.NewRequest(http.MethodPost, "/api/apps/"+app.ID+"/actions/"+queued.ID+"/resolve", bytes.NewReader(body)).WithContext(ownerCtx)
	rr2 := httptest.NewRecorder()
	router.ServeHTTP(rr2, req2)
	if rr2.Code != http.StatusConflict {
		t.Fatalf("expected 409 Conflict when resolving non-UNKNOWN action, got %d", rr2.Code)
	}
}

func TestConditionalStateUpdatePreventsOverwrite(t *testing.T) {
	store := storage.NewMemoryStore()
	_ = store.CreateApplication(context.Background(), &storage.Application{ID: "app-cond", Name: "Cond"})
	_ = store.CreateQueuedAction(context.Background(), &storage.QueuedAction{
		ID: "act-cond", AppID: "app-cond", ServiceID: "svc", Action: "RESTART", State: "UNKNOWN", ExpiresAt: time.Now().Add(time.Minute),
	})
	err := store.UpdateQueuedActionIfState(context.Background(), "act-cond", []string{"DISPATCHED"}, "", "", &storage.QueuedAction{State: "SUCCEEDED"})
	if !errors.Is(err, storage.ErrConflict) {
		t.Fatalf("expected ErrConflict, got %v", err)
	}
}

func TestClaimedActionHeartbeatAndResultAcceptedAfterExpiresAt(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_AGENT_LEASE_SEC", "120")

	app := &storage.Application{ID: "app-exp", Name: "Expiry Test App"}
	_ = store.CreateApplication(context.Background(), app)
	rawKey, hash, prefix := newAppKey()
	secret := "per-agent-expiry-secret"
	_ = store.CreateAPIKey(context.Background(), &storage.APIKey{
		ID: "key-exp", Name: "exp-agent", KeyPrefix: prefix, KeyHash: hash,
		Scopes: "agent:poll,agent:result", Role: storage.RoleOperator,
		AppID: app.ID, AgentID: "agent-exp", SigningSecret: secret,
		CreatedBy: "owner", CreatedAt: time.Now().UTC(),
	})

	queued := &storage.QueuedAction{
		ID:        "act-exp-1",
		AppID:     app.ID,
		ServiceID: "svc-1",
		Action:    "RESTART",
		State:     "APPROVED",
		ExpiresAt: time.Now().UTC().Add(80 * time.Millisecond),
	}
	queued.SignedToken = actionSignatureWithSecret(queued, secret)
	_ = store.CreateQueuedAction(context.Background(), queued)

	router := SetupRouter(store)

	// 1. Claim before expires_at
	pollReq := httptest.NewRequest(http.MethodGet, "/agent/poll", nil)
	pollReq.Header.Set("X-API-Key", rawKey)
	pollReq.Header.Set("X-Agent-ID", "agent-exp")
	pollRR := httptest.NewRecorder()
	router.ServeHTTP(pollRR, pollReq)
	if pollRR.Code != http.StatusOK {
		t.Fatalf("expected 200 on poll, got %d: %s", pollRR.Code, pollRR.Body.String())
	}
	var claimed []*storage.QueuedAction
	if err := json.Unmarshal(pollRR.Body.Bytes(), &claimed); err != nil || len(claimed) != 1 {
		t.Fatalf("expected 1 claimed action, got len=%d err=%v", len(claimed), err)
	}

	// 2. Wait for expires_at to pass while the 120s lease is still valid
	time.Sleep(120 * time.Millisecond)

	// 3. Heartbeat must still succeed
	hbBody, _ := json.Marshal(map[string]string{
		"action_id":   claimed[0].ID,
		"claim_token": claimed[0].ClaimToken,
	})
	hbReq := httptest.NewRequest(http.MethodPost, "/agent/heartbeat", bytes.NewReader(hbBody))
	hbReq.Header.Set("X-API-Key", rawKey)
	hbReq.Header.Set("X-Agent-ID", "agent-exp")
	hbReq.Header.Set("Content-Type", "application/json")
	hbRR := httptest.NewRecorder()
	router.ServeHTTP(hbRR, hbReq)
	if hbRR.Code != http.StatusOK {
		t.Fatalf("expected 200 on heartbeat after expires_at with valid lease, got %d: %s", hbRR.Code, hbRR.Body.String())
	}

	// 4. Result must still be accepted
	resBody, _ := json.Marshal(map[string]string{
		"action_id":    claimed[0].ID,
		"status":       "SUCCEEDED",
		"logs":         "completed after claim expiry",
		"signed_token": claimed[0].SignedToken,
		"claim_token":  claimed[0].ClaimToken,
	})
	resReq := httptest.NewRequest(http.MethodPost, "/agent/result", bytes.NewReader(resBody))
	resReq.Header.Set("X-API-Key", rawKey)
	resReq.Header.Set("X-Agent-ID", "agent-exp")
	resReq.Header.Set("Content-Type", "application/json")
	resRR := httptest.NewRecorder()
	router.ServeHTTP(resRR, resReq)
	if resRR.Code != http.StatusOK {
		t.Fatalf("expected 200 on result after expires_at with valid lease, got %d: %s", resRR.Code, resRR.Body.String())
	}
	got, err := store.GetQueuedAction(context.Background(), queued.ID)
	if err != nil || got.State != "SUCCEEDED" {
		t.Fatalf("expected SUCCEEDED state, got %+v err=%v", got, err)
	}
}
