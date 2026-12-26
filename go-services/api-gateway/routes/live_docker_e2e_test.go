package routes

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
	recoveryagent "github.com/aegis/go-services/recovery-agent"
)

func TestLiveDockerContainerRestartEndToEnd(t *testing.T) {
	containerName := os.Getenv("AEGIS_LIVE_DOCKER_CONTAINER")
	if containerName == "" {
		t.Skip("AEGIS_LIVE_DOCKER_CONTAINER not set; skipping live Docker E2E test")
	}

	prevWin := Safety.GetVerificationWindow()
	defer Safety.SetVerificationWindow(prevWin)

	t.Setenv("AEGIS_ACTION_SIGNING_SECRET", "live-docker-e2e-secret")
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")
	t.Setenv("AEGIS_VERIFICATION_BUCKET_SEC", "1")
	t.Setenv("AEGIS_STRICT_RBAC", "true")

	InitState()
	Safety.Reset()
	Safety.SetVerificationWindow(6 * time.Second)
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	ctx := context.Background()

	// Create proposer & approver sessions & app
	salt, _ := storage.GenerateSalt()
	hash, _ := storage.HashPassword("OperatorPass#2026", salt)
	proposerUser := &storage.User{
		ID: "usr-live-proposer", Name: "Live Proposer", Email: "proposer@aegis.local",
		PasswordHash: hash, Salt: salt, Role: storage.RoleAdmin,
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	}
	_ = store.CreateUser(ctx, proposerUser)
	proposerToken := "tok-live-proposer"
	_ = store.CreateSession(ctx, &storage.Session{
		ID: proposerToken, UserID: proposerUser.ID, ExpiresAt: time.Now().Add(time.Hour), CreatedAt: time.Now().UTC(),
	})

	opUser := &storage.User{
		ID: "usr-live-op", Name: "Live Operator", Email: "op@aegis.local",
		PasswordHash: hash, Salt: salt, Role: storage.RoleAdmin,
		CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC(),
	}
	_ = store.CreateUser(ctx, opUser)
	opToken := "tok-live-op"
	_ = store.CreateSession(ctx, &storage.Session{
		ID: opToken, UserID: opUser.ID, ExpiresAt: time.Now().Add(time.Hour), CreatedAt: time.Now().UTC(),
	})

	regReq := appRequest(t, http.MethodPost, "/api/apps", map[string]interface{}{
		"name": "Live Docker App",
		"services": []map[string]interface{}{{
			"id":              "tiny-svc",
			"name":            "tiny-svc",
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
	rawKey := regResp.APIKey

	gw := httptest.NewServer(SetupRouter(store))
	defer gw.Close()

	// 1. Open incident across 3 bad windows
	var pred PredictionOutput
	for i := 0; i < 3; i++ {
		ingestWindowMetrics(t, "tiny-svc", 650, 0.25)
		var advErr error
		pred, advErr = AdvanceIncidentWindow(time.Now().UTC())
		if advErr != nil {
			t.Fatal(advErr)
		}
		if i == 2 && (pred.IncidentState != storage.IncidentStateOpen || !pred.Incident) {
			t.Fatalf("expected OPEN incident on window 3, got state=%q incident=%v", pred.IncidentState, pred.Incident)
		}
	}
	incidentID := pred.IncidentID
	if incidentID == "" {
		t.Fatal("expected non-empty incidentID")
	}

	// 2. Propose & approve recovery action through HTTP endpoints
	proposeBody, _ := json.Marshal(map[string]interface{}{
		"service_id":      "tiny-svc",
		"action":          "RESTART",
		"expected_effect": "restore container health",
	})
	proposeReq, _ := http.NewRequest(http.MethodPost, gw.URL+"/api/apps/"+app.ID+"/actions", bytes.NewReader(proposeBody))
	proposeReq.Header.Set("Authorization", "Bearer "+proposerToken)
	proposeReq.Header.Set("Origin", "http://localhost:5173")
	proposeReq.Header.Set("Content-Type", "application/json")
	proposeResp, err := gw.Client().Do(proposeReq)
	if err != nil || proposeResp.StatusCode != http.StatusOK {
		t.Fatalf("POST /api/apps/%s/actions failed: err=%v resp=%v", app.ID, err, proposeResp)
	}
	var queued storage.QueuedAction
	if err := json.NewDecoder(proposeResp.Body).Decode(&queued); err != nil {
		_ = proposeResp.Body.Close()
		t.Fatal(err)
	}
	_ = proposeResp.Body.Close()

	_ = store.CreateRecoveryExecution(ctx, &storage.RecoveryExecution{
		ID: queued.ID, PlanID: queued.ID, ActionID: queued.ID, TargetServiceID: "tiny-svc", Status: "Queued",
	})

	approveReq, _ := http.NewRequest(http.MethodPost, gw.URL+"/api/apps/"+app.ID+"/actions/"+queued.ID+"/approve", nil)
	approveReq.Header.Set("Authorization", "Bearer "+opToken)
	approveReq.Header.Set("Origin", "http://localhost:5173")
	approveResp, err := gw.Client().Do(approveReq)
	if err != nil || approveResp.StatusCode != http.StatusOK {
		t.Fatalf("POST /api/apps/%s/actions/%s/approve failed: err=%v resp=%v", app.ID, queued.ID, err, approveResp)
	}
	_ = approveResp.Body.Close()

	startedBeforeOut, err := exec.Command("docker", "inspect", "-f", "{{.State.StartedAt}}", containerName).Output()
	if err != nil {
		t.Fatalf("docker inspect before restart failed: %v", err)
	}
	startedBefore := strings.TrimSpace(string(startedBeforeOut))

	// 3. Real recovery agent executes real `docker restart <containerName>`
	agent, err := recoveryagent.New(recoveryagent.Config{
		GatewayURL:    gw.URL,
		APIKey:        rawKey,
		AppID:         app.ID,
		SigningSecret: "live-docker-e2e-secret",
		ActionTimeout: "15s",
		StateFile:     filepath.Join(t.TempDir(), "agent-state.json"),
		Targets: map[string]recoveryagent.Target{
			"tiny-svc": {
				Executor:       "docker",
				Container:      containerName,
				AllowedActions: []string{"RESTART"},
			},
		},
	}, gw.Client(), recoveryagent.OSCommandRunner{})
	if err != nil {
		t.Fatal(err)
	}
	if err := agent.PollOnce(ctx); err != nil {
		t.Fatalf("agent PollOnce failed: %v", err)
	}

	startedAfterOut, err := exec.Command("docker", "inspect", "-f", "{{.State.StartedAt}}", containerName).Output()
	if err != nil {
		t.Fatalf("docker inspect after restart failed: %v", err)
	}
	startedAfter := strings.TrimSpace(string(startedAfterOut))
	if startedAfter == "" || startedAfter == startedBefore {
		t.Fatalf("expected container %s StartedAt to change after restart: before=%q after=%q", containerName, startedBefore, startedAfter)
	}

	// 4. Feed fresh healthy telemetry -> verification -> incident CLOSED
	for i := 0; i < 8; i++ {
		time.Sleep(500 * time.Millisecond)
		ingestWindowMetrics(t, "tiny-svc", 15, 0.0)
		if _, err := AdvanceIncidentWindow(time.Now().UTC()); err != nil {
			t.Fatal(err)
		}
	}

	WaitForRecoveryVerifications()
	exec, err := store.GetRecoveryExecution(ctx, queued.ID)
	if err != nil {
		t.Fatal(err)
	}
	if exec.Status != "Verified" {
		t.Fatalf("expected recovery execution Verified, got %q", exec.Status)
	}

	inc, err := store.GetIncident(ctx, incidentID)
	if err != nil {
		t.Fatal(err)
	}
	if inc.State != storage.IncidentStateClosed {
		t.Fatalf("expected incident CLOSED, got %q", inc.State)
	}

	req, _ := http.NewRequest(http.MethodGet, gw.URL+"/api/incidents", nil)
	req.Header.Set("Authorization", "Bearer "+opToken)
	resp, err := gw.Client().Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/incidents failed: err=%v resp=%v", err, resp)
	}
	var listed []storage.Incident
	_ = json.NewDecoder(resp.Body).Decode(&listed)
	_ = resp.Body.Close()
	if len(listed) == 0 || listed[0].State != storage.IncidentStateClosed {
		t.Fatalf("expected CLOSED incident in /api/incidents, got %+v", listed)
	}
}
