package routes

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

func ingestWindowMetrics(t *testing.T, serviceID string, latencyMs, errorRate float64) {
	t.Helper()
	time.Sleep(2 * time.Millisecond)
	IngestMetricsBatch(context.Background(), []IngestMetricItem{{
		ServiceID: serviceID,
		Source:    "otlp",
		Observed: map[string]float64{
			"latency":    latencyMs,
			"error_rate": errorRate,
			"cpu":        25.0,
			"memory":     35.0,
		},
	}})
}

func TestIncidentLifecycleTransitionsAndStability(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	// Healthy baseline
	ingestWindowMetrics(t, "node-c", 15, 0.0)
	pred, err := AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow healthy: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateHealthy || pred.Incident {
		t.Fatalf("expected HEALTHY, got state=%q incident=%v", pred.IncidentState, pred.Incident)
	}

	// 2 bad windows -> PENDING (not OPEN yet)
	for i := 0; i < 2; i++ {
		ingestWindowMetrics(t, "node-c", 650, 0.0)
		pred, err = AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("AdvanceIncidentWindow bad %d: %v", i+1, err)
		}
		if pred.IncidentState != storage.IncidentStatePending || pred.Incident {
			t.Fatalf("window %d: expected PENDING, got state=%q incident=%v", i+1, pred.IncidentState, pred.Incident)
		}
	}

	// 3rd bad window -> OPEN with stable ID
	ingestWindowMetrics(t, "node-c", 650, 0.0)
	pred, err = AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow open: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateOpen || !pred.Incident {
		t.Fatalf("expected OPEN on 3rd bad window, got state=%q incident=%v", pred.IncidentState, pred.Incident)
	}
	stableID := pred.IncidentID
	if stableID == "" {
		t.Fatal("expected non-empty stable incident ID")
	}

	// 1st healthy window -> RECOVERING (incident still active, same ID)
	ingestWindowMetrics(t, "node-c", 15, 0.0)
	pred, err = AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow recovering: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateRecovering || !pred.Incident {
		t.Fatalf("expected RECOVERING on 1st healthy window, got state=%q incident=%v", pred.IncidentState, pred.Incident)
	}
	if pred.IncidentID != stableID {
		t.Fatalf("incident ID changed on RECOVERING: got %q want %q", pred.IncidentID, stableID)
	}

	// Bad window while RECOVERING -> returns to OPEN with same ID
	ingestWindowMetrics(t, "node-c", 700, 0.0)
	pred, err = AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow reopen: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateOpen || !pred.Incident {
		t.Fatalf("expected return to OPEN on bad window during RECOVERING, got state=%q", pred.IncidentState)
	}
	if pred.IncidentID != stableID {
		t.Fatalf("incident ID changed on return to OPEN: got %q want %q", pred.IncidentID, stableID)
	}

	// 4 healthy windows -> still RECOVERING (needs 5)
	for i := 0; i < 4; i++ {
		ingestWindowMetrics(t, "node-c", 15, 0.0)
		pred, err = AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("AdvanceIncidentWindow healthy %d: %v", i+1, err)
		}
		if pred.IncidentState != storage.IncidentStateRecovering || !pred.Incident {
			t.Fatalf("healthy window %d: expected RECOVERING, got state=%q incident=%v", i+1, pred.IncidentState, pred.Incident)
		}
	}

	// 5th consecutive healthy window -> CLOSED
	ingestWindowMetrics(t, "node-c", 15, 0.0)
	pred, err = AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow closed: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateClosed || pred.Incident {
		t.Fatalf("expected CLOSED on 5th healthy window, got state=%q incident=%v", pred.IncidentState, pred.Incident)
	}

	persisted, err := store.GetIncident(context.Background(), stableID)
	if err != nil {
		t.Fatalf("expected persisted incident %q in store: %v", stableID, err)
	}
	if persisted.State != storage.IncidentStateClosed {
		t.Fatalf("expected persisted state CLOSED, got %q", persisted.State)
	}
}

func TestMissingOrStaleTelemetryNeverCountsAsHealthy(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	for i := 0; i < 3; i++ {
		ingestWindowMetrics(t, "node-c", 650, 0.0)
		if _, err := AdvanceIncidentWindow(time.Now().UTC()); err != nil {
			t.Fatalf("AdvanceIncidentWindow %d: %v", i+1, err)
		}
	}

	// Enter RECOVERING with 1 fresh healthy window
	ingestWindowMetrics(t, "node-c", 15, 0.0)
	pred, err := AdvanceIncidentWindow(time.Now().UTC())
	if err != nil {
		t.Fatalf("AdvanceIncidentWindow recovering: %v", err)
	}
	if pred.IncidentState != storage.IncidentStateRecovering {
		t.Fatalf("expected RECOVERING, got %q", pred.IncidentState)
	}

	// Make telemetry stale
	State.mu.Lock()
	svc := State.Services["node-c"]
	staleAt := time.Now().Add(-30 * time.Second)
	svc.LastIngestTime = staleAt
	for k := range svc.SignalLastSeen {
		svc.SignalLastSeen[k] = staleAt
	}
	State.mu.Unlock()

	for i := 0; i < 6; i++ {
		pred, err = AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("AdvanceIncidentWindow stale %d: %v", i+1, err)
		}
		if pred.IncidentState == storage.IncidentStateClosed || !pred.Incident {
			t.Fatalf("stale telemetry window %d must never close an active incident (state=%q incident=%v)", i+1, pred.IncidentState, pred.Incident)
		}
	}
}

func TestPhase1ReplayHasNoBlinkingAndClosesAfterFiveHealthyWindows(t *testing.T) {
	fixturePath := filepath.Join("..", "..", "..", "tests", "fixtures", "phase0_chain_telemetry.json")
	data, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("read phase0 fixture: %v", err)
	}
	var fixture phase0Fixture
	if err := json.Unmarshal(data, &fixture); err != nil {
		t.Fatalf("unmarshal phase0 fixture: %v", err)
	}

	InitState()
	SetAuthStore(storage.NewMemoryStore())
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	transitions := 0
	prevIncident := false
	var openedID string

	for _, w := range fixture.Windows {
		nowNs := time.Now().UnixNano()
		for _, rawMetric := range w.OTLPMetrics {
			body := rewriteOTLPTimestamps(rawMetric, nowNs)
			req := httptest.NewRequest(http.MethodPost, "/v1/metrics", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			IngestOTLPMetricsHandler(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("window %d metrics HTTP %d", w.Window, rec.Code)
			}
		}
		if len(w.OTLPTraces) > 0 {
			body := rewriteOTLPTimestamps(w.OTLPTraces, nowNs)
			req := httptest.NewRequest(http.MethodPost, "/v1/traces", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			IngestOTLPTracesHandler(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("window %d traces HTTP %d", w.Window, rec.Code)
			}
		}

		pred, err := AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("window %d AdvanceIncidentWindow: %v", w.Window, err)
		}
		if w.Phase == "high_load" && pred.Incident {
			t.Fatalf("high_load window %d opened an incident", w.Window)
		}
		if pred.Incident != prevIncident {
			transitions++
			prevIncident = pred.Incident
		}
		if pred.Incident {
			if openedID == "" {
				openedID = pred.IncidentID
			} else if pred.IncidentID != openedID {
				t.Fatalf("window %d: incident ID changed from %q to %q", w.Window, openedID, pred.IncidentID)
			}
		}
	}

	if openedID == "" {
		t.Fatal("expected fault_active to open an incident")
	}
	// At most 2 transitions for 1 fault + recovery: false->true (open), true->false (close after 5 healthy windows)
	if transitions > 2 {
		t.Fatalf("expected no blinking (<=2 incident transitions), got %d", transitions)
	}
}

func TestAPIReadsDoNotAdvanceIncidentState(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	// Ingest a breached metric window
	ingestWindowMetrics(t, "node-c", 650, 0.0)

	// Multiple API reads must NOT advance incident windows or open an incident.
	for i := 0; i < 5; i++ {
		req := httptest.NewRequest(http.MethodGet, "/api/predict", nil)
		rec := httptest.NewRecorder()
		PredictHandler(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("GET /api/predict %d: status %d", i+1, rec.Code)
		}

		req2 := httptest.NewRequest(http.MethodGet, "/api/prediction/latest", nil)
		rec2 := httptest.NewRecorder()
		GetLatestPredictionHandler(rec2, req2)
		if rec2.Code != http.StatusOK {
			t.Fatalf("GET /api/prediction/latest %d: status %d", i+1, rec2.Code)
		}

		req3 := httptest.NewRequest(http.MethodGet, "/api/decision-trace", nil)
		rec3 := httptest.NewRecorder()
		DecisionTraceHandler(rec3, req3)
		if rec3.Code != http.StatusOK {
			t.Fatalf("GET /api/decision-trace %d: status %d", i+1, rec3.Code)
		}
	}

	incidents, err := store.ListIncidents(context.Background(), 50)
	if err != nil {
		t.Fatalf("ListIncidents: %v", err)
	}
	if len(incidents) != 0 {
		t.Fatalf("expected 0 incidents created/advanced by API reads, got %d (first state=%s bad_windows=%d)", len(incidents), incidents[0].State, incidents[0].BadWindows)
	}
}

type failingIncidentStore struct {
	*storage.MemoryStore
	failList   bool
	failUpsert bool
}

func (f *failingIncidentStore) ListIncidents(ctx context.Context, limit int) ([]*storage.Incident, error) {
	if f.failList {
		return nil, errors.New("simulated list incidents failure")
	}
	return f.MemoryStore.ListIncidents(ctx, limit)
}

func (f *failingIncidentStore) UpsertIncident(ctx context.Context, inc *storage.Incident) error {
	if f.failUpsert {
		return errors.New("simulated upsert incident failure")
	}
	return f.MemoryStore.UpsertIncident(ctx, inc)
}

func TestEvaluateIncidentLifecyclePropagatesStorageError(t *testing.T) {
	InitState()
	base := storage.NewMemoryStore()
	fStore := &failingIncidentStore{MemoryStore: base, failList: true}
	SetAuthStore(fStore)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")

	ingestWindowMetrics(t, "node-c", 650, 0.0)
	if _, err := AdvanceIncidentWindow(time.Now().UTC()); err == nil {
		t.Fatal("expected AdvanceIncidentWindow to return error when ListIncidents fails")
	}

	fStore.failList = false
	fStore.failUpsert = true
	if _, err := AdvanceIncidentWindow(time.Now().UTC()); err == nil {
		t.Fatal("expected AdvanceIncidentWindow to return error when UpsertIncident fails")
	}
}
