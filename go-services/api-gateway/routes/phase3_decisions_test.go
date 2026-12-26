package routes

import (
	"context"
	"testing"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

func TestCPUOrMemoryAloneUnderLoadIsNotFailure(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "3")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	for i := 0; i < 5; i++ {
		time.Sleep(2 * time.Millisecond)
		IngestMetricsBatch(context.Background(), []IngestMetricItem{{
			ServiceID: "node-c",
			Source:    "otlp",
			Observed: map[string]float64{
				"cpu":        96.0,
				"memory":     94.0,
				"latency":    20.0,
				"error_rate": 0.0,
			},
		}})
		pred, err := AdvanceIncidentWindow(time.Now().UTC())
		if err != nil {
			t.Fatalf("window %d AdvanceIncidentWindow: %v", i+1, err)
		}
		if pred.Incident || pred.IncidentState == storage.IncidentStateOpen {
			t.Fatalf("window %d: CPU/memory alone under load must not open an incident (state=%q)", i+1, pred.IncidentState)
		}
	}
}

func TestIndependentFaultsOnConnectedServicesNotMerged(t *testing.T) {
	InitState()
	store := storage.NewMemoryStore()
	SetAuthStore(store)
	t.Setenv("AEGIS_SCRAPE_INTERVAL_SEC", "2")
	t.Setenv("AEGIS_INCIDENT_OPEN_WINDOWS", "2")
	t.Setenv("AEGIS_INCIDENT_CLOSE_WINDOWS", "5")

	State.mu.Lock()
	State.Services["svc-a"] = &Microservice{
		ID: "svc-a", Name: "svc-a", Status: "healthy", Dependencies: []string{"svc-b"},
	}
	State.Services["svc-b"] = &Microservice{
		ID: "svc-b", Name: "svc-b", Status: "healthy",
	}
	State.ServiceOrder = []string{"svc-a", "svc-b"}
	State.mu.Unlock()

	for i := 0; i < 2; i++ {
		time.Sleep(2 * time.Millisecond)
		IngestMetricsBatch(context.Background(), []IngestMetricItem{
			{
				ServiceID: "svc-a",
				Source:    "otlp",
				Observed: map[string]float64{
					"queue_depth": 50.0,
					"latency":     420.0,
					"error_rate":  0.0,
				},
			},
			{
				ServiceID: "svc-b",
				Source:    "otlp",
				Observed: map[string]float64{
					"db_wait":    600.0,
					"latency":    500.0,
					"error_rate": 0.0,
				},
			},
		})
		if _, err := AdvanceIncidentWindow(time.Now().UTC()); err != nil {
			t.Fatalf("window %d AdvanceIncidentWindow: %v", i+1, err)
		}
	}

	incidents, err := store.ListIncidents(context.Background(), 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(incidents) != 2 {
		t.Fatalf("expected 2 independent incidents for connected services with distinct faults, got %d: %+v", len(incidents), incidents)
	}
}

func TestScaleUpVerificationSucceedsWhenIdle(t *testing.T) {
	InitState()
	Safety.Reset()
	Safety.SetVerificationWindow(500 * time.Millisecond)
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	State.mu.Lock()
	State.Services["svc-idle"] = &Microservice{
		ID: "svc-idle", Name: "svc-idle", Status: "degraded", Replicas: 1, MaxReplicas: 5,
	}
	State.mu.Unlock()

	planID := "plan-scale-idle"
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID: planID, PlanID: planID, ActionID: "act-scale", ActionType: "SCALE_UP", TargetServiceID: "svc-idle", Status: "Verifying",
	})

	startRecoveryVerification(planID, "act-scale", "svc-idle", "SCALE_UP", "Scale Up", "svc-idle", 60.0, 1, map[string]string{"replicas": "2"}, nil)

	base := time.Now().Add(10 * time.Second)
	for i := 0; i < 3; i++ {
		now := base.Add(time.Duration(i*10) * time.Second)
		State.mu.Lock()
		svc := State.Services["svc-idle"]
		svc.DataStatus = "fresh"
		svc.Status = "healthy"
		svc.Replicas = 2
		svc.RPS = 0.0 // idle!
		svc.ErrorRate = 0.0
		svc.Latency = 15.0
		svc.LastIngestTime = now
		svc.ObservedSignals = []string{"replicas", "rps", "error_rate", "latency"}
		svc.SignalLastSeen = map[string]time.Time{"replicas": now, "rps": now, "error_rate": now, "latency": now}
		State.mu.Unlock()
		time.Sleep(120 * time.Millisecond)
	}
	WaitForRecoveryVerifications()

	exec, err := store.GetRecoveryExecution(context.Background(), planID)
	if err != nil {
		t.Fatal(err)
	}
	if exec.Status != "Verified" {
		t.Fatalf("expected SCALE_UP when idle (RPS=0) to be Verified, got %q", exec.Status)
	}
}

func TestVerificationSurvivesGatewayRestart(t *testing.T) {
	InitState()
	Safety.Reset()
	Safety.SetVerificationWindow(500 * time.Millisecond)
	store := storage.NewMemoryStore()
	SetAuthStore(store)

	State.mu.Lock()
	State.Services["svc-restart"] = &Microservice{
		ID: "svc-restart", Name: "svc-restart", Status: "degraded", Replicas: 1, MaxReplicas: 5,
	}
	State.mu.Unlock()

	planID := "plan-survive-restart"
	_ = store.CreateRecoveryExecution(context.Background(), &storage.RecoveryExecution{
		ID:              planID,
		PlanID:          planID,
		ActionID:        "act-restart",
		ActionType:      "RESTART",
		TargetServiceID: "svc-restart",
		Status:          "Verifying",
		RiskBefore:      75.0,
		MetricsBefore:   map[string]interface{}{"replicas": 1},
		StartedAt:       time.Now().UTC(),
	})

	// Simulate gateway restart: call ResumePendingVerifications without calling startRecoveryVerification directly.
	ResumePendingVerifications(context.Background(), store)

	base := time.Now().Add(10 * time.Second)
	for i := 0; i < 3; i++ {
		now := base.Add(time.Duration(i*10) * time.Second)
		State.mu.Lock()
		svc := State.Services["svc-restart"]
		svc.DataStatus = "fresh"
		svc.Status = "healthy"
		svc.ErrorRate = 0.0
		svc.Latency = 18.0
		svc.LastIngestTime = now
		svc.ObservedSignals = []string{"error_rate", "latency"}
		svc.SignalLastSeen = map[string]time.Time{"error_rate": now, "latency": now}
		State.mu.Unlock()
		time.Sleep(120 * time.Millisecond)
	}
	WaitForRecoveryVerifications()

	exec, err := store.GetRecoveryExecution(context.Background(), planID)
	if err != nil {
		t.Fatal(err)
	}
	if exec.Status != "Verified" {
		t.Fatalf("expected verification to survive restart and reach Verified, got %q", exec.Status)
	}
}
