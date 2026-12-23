package main

import "testing"

func TestAssessPlanRiskIgnoresCallerRiskAndRequiresApproval(t *testing.T) {
	risk, score, approval := assessPlanRisk([]RecoveryPlanStep{{ActionType: "SCALE_UP"}})
	if risk != "MEDIUM" || score != 0.5 || !approval {
		t.Fatalf("scale risk = %q %.2f approval=%v", risk, score, approval)
	}
	risk, _, approval = assessPlanRisk([]RecoveryPlanStep{{ActionType: "RESTART"}})
	if risk != "HIGH" || !approval {
		t.Fatalf("restart risk = %q approval=%v", risk, approval)
	}
	risk, _, approval = assessPlanRisk(nil)
	if risk != "HIGH" || !approval {
		t.Fatalf("empty plan risk = %q approval=%v", risk, approval)
	}
}
