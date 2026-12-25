package routes

import (
	"testing"
	"time"
)

func TestHoldStatus(t *testing.T) {
	svc, now := &Microservice{}, time.Now()
	holdStatus(svc, "critical", now)
	if got := holdStatus(svc, "healthy", now.Add(2*time.Second)); got != "critical" {
		t.Fatalf("within hold (healthy): got %s", got)
	}
	if got := holdStatus(svc, "unknown", now.Add(4*time.Second)); got != "critical" {
		t.Fatalf("within hold (low-traffic unknown): got %s", got)
	}
	if got := holdStatus(svc, "healthy", now.Add(incidentHold+time.Second)); got != "healthy" {
		t.Fatalf("after hold: got %s", got)
	}
}

func TestPickDeepestUnhealthyRoot(t *testing.T) {
	services := map[string]*Microservice{
		"gateway": {ID: "gateway", Dependencies: []string{"api"}},
		"api":     {ID: "api", Dependencies: []string{"db"}},
		"db":      {ID: "db"},
		"other":   {ID: "other"},
	}
	devScores := map[string]float64{
		"gateway": 9.5,
		"api":     6.0,
		"db":      4.0,
		"other":   2.0,
	}

	rootID, group := pickDeepestUnhealthyRoot(devScores, services)
	if rootID != "db" {
		t.Fatalf("expected deepest unhealthy dependency 'db', got %q", rootID)
	}
	if len(group) != 3 {
		t.Fatalf("expected 3 grouped dependent services, got %v", group)
	}
}

func TestPickDeepestUnhealthyRootHandlesCycle(t *testing.T) {
	services := map[string]*Microservice{
		"svc-a": {ID: "svc-a", Dependencies: []string{"svc-b"}},
		"svc-b": {ID: "svc-b", Dependencies: []string{"svc-a"}},
	}
	devScores := map[string]float64{
		"svc-a": 3.0,
		"svc-b": 7.0,
	}

	rootID, group := pickDeepestUnhealthyRoot(devScores, services)
	if rootID != "svc-b" {
		t.Fatalf("expected highest-deviation cycle node 'svc-b', got %q", rootID)
	}
	if len(group) != 2 {
		t.Fatalf("expected 2 grouped cycle services, got %v", group)
	}
}
