package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/aegis/go-services/internal/httpsecurity"
	orchestrator "github.com/aegis/go-services/orchestrator-adapter"
)

type SubmitPlanRequest struct {
	PlanID    string             `json:"plan_id"`
	RiskLevel string             `json:"risk_level"`
	RiskScore float64            `json:"risk_score"`
	Steps     []RecoveryPlanStep `json:"steps"`
}

type ApprovePlanRequest struct {
	PlanID string `json:"plan_id"`
}

func assessPlanRisk(steps []RecoveryPlanStep) (string, float64, bool) {
	if len(steps) == 0 {
		return "HIGH", 1.0, true
	}
	// Caller supplied risk is advisory. Recovery policy owns this decision.
	for _, step := range steps {
		switch strings.ToUpper(strings.TrimSpace(step.ActionType)) {
		case "SCALE_UP", "SCALE":
			return "MEDIUM", 0.5, true
		default:
			return "HIGH", 0.85, true
		}
	}
	return "HIGH", 1.0, true
}

func main() {
	log.Println("[recovery-engine] Aegis Recovery Engine initializing (Phase 4)...")

	dockerAdapter := orchestrator.NewDockerAdapter()
	executor := NewExecutor(dockerAdapter)
	approvalGate := NewApprovalGate()
	grpcClient := NewPythonGRPCClient(os.Getenv("PYTHON_GRPC_ADDR"))

	_ = grpcClient

	mux := http.NewServeMux()

	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"UP","service":"recovery-engine","phase":4}`))
	})

	mux.HandleFunc("/plan/submit", func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimSpace(os.Getenv("AEGIS_RECOVERY_TOKEN"))
		if token == "" || strings.TrimSpace(r.Header.Get("X-Aegis-Recovery-Token")) != token {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var req SubmitPlanRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		if strings.EqualFold(strings.TrimSpace(r.Header.Get("X-Dry-Run")), "true") {
			w.Header().Set("Content-Type", "application/json")
			if err := executor.ValidatePlan(req.Steps); err != nil {
				w.WriteHeader(http.StatusBadRequest)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"status":  "invalid_plan",
					"dry_run": true,
					"plan_id": req.PlanID,
					"error":   err.Error(),
				})
				return
			}
			w.WriteHeader(http.StatusOK)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":            "dry_run",
				"dry_run":           true,
				"plan_id":           req.PlanID,
				"risk_level":        strings.ToUpper(req.RiskLevel),
				"requires_approval": strings.ToUpper(req.RiskLevel) != "LOW",
				"steps_validated":   len(req.Steps),
			})
			return
		}

		req.RiskLevel, req.RiskScore, _ = assessPlanRisk(req.Steps)

		autoApproved := approvalGate.RequestApproval(req.PlanID, req.RiskLevel, req.RiskScore, req.Steps)
		w.Header().Set("Content-Type", "application/json")

		if autoApproved {
			result, err := executor.ExecutePlan(context.Background(), req.PlanID, req.Steps)
			if err != nil {
				w.WriteHeader(http.StatusInternalServerError)
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"status":  "execution_failed",
					"plan_id": req.PlanID,
					"result":  result,
				})
				return
			}
			w.WriteHeader(http.StatusOK)
			statusVal := "auto_executed"
			if result.Simulated {
				statusVal = "simulated"
			}
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":    statusVal,
				"simulated": result.Simulated,
				"plan_id":   req.PlanID,
				"result":    result,
			})
			return
		}

		// Held pending human authorization
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":  "held_for_approval",
			"plan_id": req.PlanID,
			"risk":    req.RiskLevel,
			"message": "High-risk recovery action requires operator approval.",
		})
	})

	mux.HandleFunc("/plan/pending", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		pending := approvalGate.ListPending()
		_ = json.NewEncoder(w).Encode(pending)
	})

	mux.HandleFunc("/plan/approve", func(w http.ResponseWriter, r *http.Request) {
		token := strings.TrimSpace(os.Getenv("AEGIS_RECOVERY_TOKEN"))
		if token == "" || strings.TrimSpace(r.Header.Get("X-Aegis-Recovery-Token")) != token {
			http.Error(w, "Unauthorized", http.StatusUnauthorized)
			return
		}
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var req ApprovePlanRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		plan, err := approvalGate.GetPlan(req.PlanID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusNotFound)
			return
		}
		if plan.Status != "pending" {
			http.Error(w, "plan is not awaiting approval", http.StatusConflict)
			return
		}

		if !approvalGate.Approve(req.PlanID) {
			http.Error(w, "plan approval could not be recorded", http.StatusConflict)
			return
		}
		result, execErr := executor.ExecutePlan(context.Background(), plan.PlanID, plan.Steps)

		w.Header().Set("Content-Type", "application/json")
		if execErr != nil {
			w.WriteHeader(http.StatusInternalServerError)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"status":  "execution_failed",
				"plan_id": req.PlanID,
				"result":  result,
			})
			return
		}

		w.WriteHeader(http.StatusOK)
		statusVal := "approved_and_executed"
		if result.Simulated {
			statusVal = "simulated"
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":    statusVal,
			"simulated": result.Simulated,
			"plan_id":   req.PlanID,
			"result":    result,
		})
	})

	internalHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" {
			mux.ServeHTTP(w, r)
			return
		}
		token := strings.TrimSpace(os.Getenv("AEGIS_RECOVERY_TOKEN"))
		provided := strings.TrimSpace(r.Header.Get("X-Aegis-Recovery-Token"))
		if token == "" || subtle.ConstantTimeCompare([]byte(token), []byte(provided)) != 1 {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		mux.ServeHTTP(w, r)
	})
	srv := &http.Server{Addr: ":8092", Handler: internalHandler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, MaxHeaderBytes: 1 << 20}
	if strings.EqualFold(os.Getenv("AEGIS_ENV"), "production") {
		tlsConfig, err := httpsecurity.ServerTLSConfig()
		if err != nil {
			log.Fatal("[recovery-engine] internal TLS configuration is invalid")
		}
		srv.TLSConfig = tlsConfig
	}
	go func() {
		log.Println("[recovery-engine] Internal HTTP listener starting")
		var err error
		if strings.EqualFold(os.Getenv("AEGIS_ENV"), "production") {
			err = srv.ListenAndServeTLS("", "")
		} else {
			err = srv.ListenAndServe()
		}
		if err != nil && err != http.ErrServerClosed {
			log.Printf("[recovery-engine] HTTP server error: %v", err)
		}
	}()
	healthMux := http.NewServeMux()
	healthMux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"UP","service":"recovery-engine"}`))
	})
	go func() {
		healthSrv := &http.Server{Addr: "127.0.0.1:8093", Handler: healthMux, ReadHeaderTimeout: 2 * time.Second, ReadTimeout: 2 * time.Second, WriteTimeout: 2 * time.Second}
		if err := healthSrv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Printf("[recovery-engine] Health listener error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit
	log.Println("[recovery-engine] Shutting down...")
}
