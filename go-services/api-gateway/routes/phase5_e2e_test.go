package routes

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
	recoveryagent "github.com/aegis/go-services/recovery-agent"
)

type e2eCommandRunner struct {
	calls [][]string
}

func (r *e2eCommandRunner) Run(_ context.Context, name string, args ...string) (string, error) {
	cmd := append([]string{name}, args...)
	r.calls = append(r.calls, cmd)
	return "ok: " + name, nil
}

func runE2EIncidentToClosed(t *testing.T, executorName string, targetCfg recoveryagent.Target, wantCmd []string) {
	t.Helper()

	prevWin := Safety.GetVerificationWindow()
	Safety.SetVerificationWindow(2 * time.Second)
	defer Safety.SetVerificationWindow(prevWin)

	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "phase5-e2e-secret")
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")
	t.Setenv("AEGIS_VERIFICATION_BUCKET_SEC", "10")

	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	regReq := appRequest(t, http.MethodPost, "/api/apps", map[string]interface{}{
		"name": "E2E " + executorName,
		"services": []map[string]interface{}{{
			"id":              "node-c",
			"name":            "node-c",
			"mode":            "execute",
			"allowed_actions": []string{"RESTART"},
		}},
	})
	regRR := httptest.NewRecorder()
	CreateApplicationHandler(regRR, regReq)
	if regRR.Code != http.StatusCreated {
		t.Fatalf("registration HTTP %d: %s", regRR.Code, regRR.Body.String())
	}
	var regResp struct {
		Application storage.Application `json:"application"`
		APIKey      string              `json:"api_key"`
	}
	if err := json.Unmarshal(regRR.Body.Bytes(), &regResp); err != nil {
		t.Fatal(err)
	}
	app := &regResp.Application
	rawAPIKey := regResp.APIKey

	// 1. One incident: 3 bad windows on node-c -> OPEN
	var pred PredictionOutput
	for i := 0; i < 3; i++ {
		ingestWindowMetrics(t, "node-c", 650, 0.0)
		var advErr error
		pred, advErr = AdvanceIncidentWindow(time.Now().UTC())
		if advErr != nil {
			t.Fatal(advErr)
		}
	}
	if pred.IncidentState != storage.IncidentStateOpen || !pred.Incident {
		t.Fatalf("[%s] expected OPEN incident, got state=%q incident=%v", executorName, pred.IncidentState, pred.Incident)
	}
	incidentID := pred.IncidentID
	if incidentID == "" {
		t.Fatalf("[%s] expected non-empty incident ID", executorName)
	}

	// 2. Diagnosis: root cause is node-c
	if pred.RootCauseServiceID != "node-c" {
		t.Fatalf("[%s] expected diagnosed root cause node-c, got %q", executorName, pred.RootCauseServiceID)
	}

	// 3. Approval: queue signed action + execution record
	queued, err := QueueApprovedRecoveryAction(
		context.Background(),
		store,
		"plan-e2e-"+executorName,
		"act-e2e-"+executorName,
		"node-c",
		"RESTART",
		app.ID,
		"node-c",
		"operator@example.com",
		nil,
	)
	if err != nil {
		t.Fatal(err)
	}
	if err := store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID:              queued.ID,
		PlanID:          queued.ID,
		ActionID:        queued.Action,
		TargetServiceID: "node-c",
		Status:          "Queued",
	}); err != nil {
		t.Fatal(err)
	}

	// 4. Recovery via pull-based recovery-agent (Docker or systemd executor)
	router := SetupRouter(store)
	srv := httptest.NewServer(router)
	defer srv.Close()

	runner := &e2eCommandRunner{}
	agent, err := recoveryagent.New(recoveryagent.Config{
		GatewayURL:    srv.URL,
		APIKey:        rawAPIKey,
		AppID:         app.ID,
		SigningSecret: "phase5-e2e-secret",
		StateFile:     filepath.Join(t.TempDir(), "agent-state.json"),
		Targets:       map[string]recoveryagent.Target{"node-c": targetCfg},
	}, srv.Client(), runner)
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("[%s] agent.PollOnce failed: %v", executorName, err)
	}
	if len(runner.calls) != 1 || !reflect.DeepEqual(runner.calls[0], wantCmd) {
		t.Fatalf("[%s] expected command %v, got %v", executorName, wantCmd, runner.calls)
	}

	// Command success alone must NOT mark Verified.
	afterCmd, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if afterCmd.Status == "Verified" {
		t.Fatalf("[%s] command success alone must not mark Verified", executorName)
	}

	// 5. Verified: supply 3 consecutive fresh healthy telemetry windows
	base := time.Now().Add(10 * time.Second)
	for i := 0; i < 3; i++ {
		now := base.Add(time.Duration(i*10) * time.Second)
		State.mu.Lock()
		svc := State.Services["node-c"]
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

	verifiedExec, err := store.GetRecoveryExecution(context.Background(), queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if verifiedExec.Status != "Verified" {
		t.Fatalf("[%s] expected Verified after 3 fresh healthy windows, got %q", executorName, verifiedExec.Status)
	}

	// 6. Closed: supply consecutive fresh healthy windows until incident transitions to CLOSED
	closed := false
	for i := 0; i < 5; i++ {
		ingestWindowMetrics(t, "node-c", 15.0, 0.0)
		var advErr error
		pred, advErr = AdvanceIncidentWindow(time.Now().UTC())
		if advErr != nil {
			t.Fatal(advErr)
		}
		if pred.IncidentState == storage.IncidentStateClosed {
			closed = true
			break
		}
	}
	if !closed || pred.Incident {
		t.Fatalf("[%s] expected CLOSED incident within 5 healthy windows, got state=%q incident=%v", executorName, pred.IncidentState, pred.Incident)
	}
	persisted, err := store.GetIncident(context.Background(), incidentID)
	if err != nil {
		t.Fatal(err)
	}
	if persisted.State != storage.IncidentStateClosed {
		t.Fatalf("[%s] expected persisted incident state CLOSED, got %q", executorName, persisted.State)
	}

	// Also verify /api/incidents returns the closed incident.
	req := httptest.NewRequest(http.MethodGet, "/api/incidents", nil)
	req = req.WithContext(context.WithValue(req.Context(), CallerCtxKey, &storage.CallerContext{
		ActorID: "viewer-1", Email: "viewer@example.com", Role: storage.RoleViewer,
	}))
	rr := httptest.NewRecorder()
	ListIncidentsHandler(rr, req)
	if rr.Code != http.StatusOK {
		t.Fatalf("[%s] GET /api/incidents HTTP %d: %s", executorName, rr.Code, rr.Body.String())
	}
	var listed []storage.Incident
	if err := json.NewDecoder(bytes.NewReader(rr.Body.Bytes())).Decode(&listed); err != nil || len(listed) == 0 || listed[0].State != storage.IncidentStateClosed {
		t.Fatalf("[%s] expected CLOSED incident in /api/incidents, got %s (err=%v)", executorName, rr.Body.String(), err)
	}
}

func TestPhase5EndToEndDockerAndSystemd(t *testing.T) {
	t.Run("docker", func(t *testing.T) {
		runE2EIncidentToClosed(t, "docker", recoveryagent.Target{
			Executor:       "docker",
			Container:      "node-c-container",
			AllowedActions: []string{"RESTART"},
		}, []string{"docker", "restart", "node-c-container"})
	})

	t.Run("systemd", func(t *testing.T) {
		runE2EIncidentToClosed(t, "systemd", recoveryagent.Target{
			Executor:       "systemd",
			SystemdUnit:    "node-c.service",
			AllowedActions: []string{"RESTART"},
		}, []string{"systemctl", "restart", "node-c.service"})
	})
}
