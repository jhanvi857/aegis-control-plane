package storage

import (
	"context"
	"os"
	"sync"
	"testing"
	"time"
)

func TestPostgresLiveConcurrentClaimsAndIncidentPersistence(t *testing.T) {
	dsn := os.Getenv("AEGIS_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("AEGIS_TEST_POSTGRES_DSN not set; skipping live Postgres test")
	}

	store, err := NewPostgresStore(dsn)
	if err != nil {
		t.Fatalf("NewPostgresStore: %v", err)
	}
	defer func() { _ = store.Close() }()

	ctx := context.Background()

	// 1. Incident persistence across lifecycle states
	now := time.Now().UTC().Truncate(time.Microsecond)
	openedAt := now.Add(2 * time.Second)
	recoveringAt := now.Add(4 * time.Second)
	closedAt := now.Add(8 * time.Second)
	inc := &Incident{
		ID:               "inc-live-pg-1",
		GroupKey:         "node-b,node-c|latency",
		State:            IncidentStatePending,
		RootServiceID:    "node-c",
		AffectedServices: []string{"node-b", "node-c"},
		FaultFamily:      "latency",
		OpenWindows:      3,
		CloseWindows:     5,
		BadWindows:       1,
		GoodWindows:      0,
		LastUpdatedAt:    now,
		CreatedAt:        now,
	}
	if err := store.UpsertIncident(ctx, inc); err != nil {
		t.Fatalf("UpsertIncident PENDING: %v", err)
	}
	inc.State = IncidentStateOpen
	inc.BadWindows = 3
	inc.OpenedAt = &openedAt
	inc.LastUpdatedAt = openedAt
	if err := store.UpsertIncident(ctx, inc); err != nil {
		t.Fatalf("UpsertIncident OPEN: %v", err)
	}
	inc.State = IncidentStateRecovering
	inc.GoodWindows = 1
	inc.RecoveringAt = &recoveringAt
	inc.LastUpdatedAt = recoveringAt
	if err := store.UpsertIncident(ctx, inc); err != nil {
		t.Fatalf("UpsertIncident RECOVERING: %v", err)
	}
	inc.State = IncidentStateClosed
	inc.GoodWindows = 5
	inc.ClosedAt = &closedAt
	inc.LastUpdatedAt = closedAt
	if err := store.UpsertIncident(ctx, inc); err != nil {
		t.Fatalf("UpsertIncident CLOSED: %v", err)
	}

	got, err := store.GetIncident(ctx, inc.ID)
	if err != nil {
		t.Fatalf("GetIncident: %v", err)
	}
	if got.State != IncidentStateClosed || got.RootServiceID != "node-c" || len(got.AffectedServices) != 2 || got.ClosedAt == nil {
		t.Fatalf("unexpected persisted incident: %+v", got)
	}
	listed, err := store.ListIncidents(ctx, 10)
	if err != nil || len(listed) == 0 {
		t.Fatalf("ListIncidents failed: len=%d err=%v", len(listed), err)
	}

	// 2. Concurrent atomic claims (FOR UPDATE SKIP LOCKED)
	app := &Application{
		ID:   "app-pg-live",
		Name: "PG Live App",
		Services: []ApplicationService{{
			ID: "svc-a", Name: "svc-a", Mode: "execute", AllowedActions: []string{"RESTART"},
		}},
		CreatedAt: now,
	}
	if err := store.CreateApplication(ctx, app); err != nil {
		t.Fatalf("CreateApplication: %v", err)
	}

	action := &QueuedAction{
		ID:          "act-pg-live-1",
		AppID:       app.ID,
		ServiceID:   "svc-a",
		Action:      "RESTART",
		RiskLevel:   "low",
		State:       "APPROVED",
		ExpiresAt:   now.Add(5 * time.Minute),
		ApprovedBy:  "admin@aegis.local",
		ApprovedAt:  &now,
		SignedToken: "tok-pg-live",
		Parameters:  map[string]string{},
		CreatedAt:   now,
	}
	if err := store.CreateQueuedAction(ctx, action); err != nil {
		t.Fatalf("CreateQueuedAction: %v", err)
	}

	var wg sync.WaitGroup
	results := make([][]*QueuedAction, 4)
	errs := make([]error, 4)
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			results[idx], errs[idx] = store.ClaimQueuedActions(ctx, app.ID, "key:agent-"+string(rune('1'+idx)), 30*time.Second)
		}(i)
	}
	wg.Wait()

	totalClaimed := 0
	for i := 0; i < 4; i++ {
		if errs[i] != nil {
			t.Fatalf("agent %d ClaimQueuedActions error: %v", i, errs[i])
		}
		totalClaimed += len(results[i])
	}
	if totalClaimed != 1 {
		t.Fatalf("expected exactly 1 atomic claim across 4 concurrent Postgres agents, got %d", totalClaimed)
	}
}
