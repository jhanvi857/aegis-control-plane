package routes

import (
	"testing"
	"time"
)

func TestIsMetricBreachedRequiresObservedSignal(t *testing.T) {
	cfg := getIncidentGateConfig()
	svc := &Microservice{
		Status:  "critical",
		Latency: cfg.LatencyThreshold + 10,
	}

	if isMetricBreached(svc, cfg) {
		t.Fatal("status and an unobserved metric must not open the incident gate")
	}

	svc.SignalLastSeen = map[string]time.Time{
		"latency": time.Now().UTC(),
	}
	if !isMetricBreached(svc, cfg) {
		t.Fatal("a fresh observed threshold breach should open the metric gate")
	}
}

func TestPolicyStatusRequiresThreeObservationsAndGroupsImpactResource(t *testing.T) {
	cfg := getIncidentGateConfig()
	seen := time.Now().UTC()
	svc := &Microservice{ObservedSignals: []string{"latency", "cpu"},
		SignalLastSeen: map[string]time.Time{"latency": seen, "cpu": seen},
		Latency:        cfg.LatencyThreshold + 1, CPU: cfg.CPUThreshold + 1,
		BreachStreaks: map[string]int{"latency": 2, "cpu": 2}}
	if got := policyStatus(svc, cfg); got != "healthy" {
		t.Fatalf("two observations = %s, want healthy", got)
	}
	svc.BreachStreaks["latency"] = 3
	svc.BreachStreaks["cpu"] = 3
	if got := policyStatus(svc, cfg); got != "critical" {
		t.Fatalf("sustained impact and resource = %s, want critical", got)
	}
	if svc.AlertReason == "" {
		t.Fatal("critical status should name the triggering metric and limit")
	}
}
