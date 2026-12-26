package routes

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/aegis/go-services/api-gateway/recoveryexecutor"
	"github.com/aegis/go-services/api-gateway/storage"
	"github.com/aegis/go-services/internal/httpsecurity"
	"github.com/gorilla/mux"
)

var (
	recoveryWG            sync.WaitGroup
	activeVerificationsMu sync.Mutex
	activeVerifications   = map[string]bool{}
)

func errorString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

func WaitForRecoveryVerifications() {
	recoveryWG.Wait()
}

// ResumePendingVerifications restarts verification loops for any RecoveryExecution
// records left in "Verifying" state across a gateway restart.
func ResumePendingVerifications(ctx context.Context, store storage.Store) {
	if store == nil {
		return
	}
	execs, err := store.ListRecoveryExecutions(ctx, 500)
	if err != nil {
		return
	}
	for _, exec := range execs {
		if exec == nil || exec.Status != "Verifying" {
			continue
		}
		replicasBefore := 1
		var params map[string]string
		if exec.MetricsBefore != nil {
			if rawRep, ok := exec.MetricsBefore["replicas"]; ok {
				switch v := rawRep.(type) {
				case float64:
					if int(v) > 0 {
						replicasBefore = int(v)
					}
				case int:
					if v > 0 {
						replicasBefore = v
					}
				}
			}
			if rawTarget, ok := exec.MetricsBefore["target_replicas"]; ok {
				switch v := rawTarget.(type) {
				case float64:
					if int(v) > 0 {
						params = map[string]string{"replicas": strconv.Itoa(int(v))}
					}
				case int:
					if v > 0 {
						params = map[string]string{"replicas": strconv.Itoa(v)}
					}
				case string:
					if strings.TrimSpace(v) != "" {
						params = map[string]string{"replicas": strings.TrimSpace(v)}
					}
				}
			}
		}
		svcName := exec.TargetServiceID
		State.mu.RLock()
		if svc := State.Services[exec.TargetServiceID]; svc != nil && svc.Name != "" {
			svcName = svc.Name
		}
		State.mu.RUnlock()
		startTime := exec.StartedAt
		if startTime.IsZero() {
			startTime = time.Now().UTC()
		}
		startRecoveryVerificationWithStart(exec.ID, exec.ActionID, exec.TargetServiceID, exec.ActionType, "Remediation: "+exec.ActionType+" on "+svcName, svcName, exec.RiskBefore, replicasBefore, params, nil, startTime)
	}
}

func startRecoveryVerification(planID, actionID, targetID, actionType, actionTitle, svcName string, rBefore float64, replicasBefore int, params map[string]string, memoryLeaks []MemoryLeakAssessment) {
	startRecoveryVerificationWithStart(planID, actionID, targetID, actionType, actionTitle, svcName, rBefore, replicasBefore, params, memoryLeaks, time.Now())
}

func startRecoveryVerificationWithStart(planID, actionID, targetID, actionType, actionTitle, svcName string, rBefore float64, replicasBefore int, params map[string]string, memoryLeaks []MemoryLeakAssessment, start time.Time) {
	activeVerificationsMu.Lock()
	if activeVerifications[planID] {
		activeVerificationsMu.Unlock()
		return
	}
	activeVerifications[planID] = true
	activeVerificationsMu.Unlock()

	recoveryWG.Add(1)
	go func(pID, targetNode, actType, aTitle, tName string, riskBefore float64) {
		defer func() {
			activeVerificationsMu.Lock()
			delete(activeVerifications, pID)
			activeVerificationsMu.Unlock()
			recoveryWG.Done()
		}()
		if start.IsZero() {
			start = time.Now()
		}
		memoryRestart := strings.HasPrefix(actionID, "memory-leak-restart-")
		window := 30 * time.Second
		if Safety != nil {
			vw := Safety.GetVerificationWindow()
			if vw > 0 {
				window = vw
			}
		}
		if window <= 0 {
			if flag.Lookup("test.v") != nil {
				window = 100 * time.Millisecond
			} else {
				window = 30 * time.Second
			}
		}
		if memoryRestart {
			window = memoryLeakVerificationWindow(window)
		}
		memoryLimit := memoryLeakLimitForService(targetNode, memoryLeaks)
		deadline := start.Add(window)

		verified := false
		postActionTelemetry := false
		trafficReachedScaledReplica := false
		var finalMetrics map[string]interface{}
		windowResults := map[int64]bool{}
		scaleTarget := replicasBefore + 1
		if requested, parseErr := strconv.Atoi(params["replicas"]); parseErr == nil && requested > 0 {
			scaleTarget = requested
		}

		checkInterval := 1 * time.Second
		if window <= 200*time.Millisecond {
			checkInterval = 20 * time.Millisecond
		} else if window < 3*time.Second || flag.Lookup("test.v") != nil {
			checkInterval = 100 * time.Millisecond
		}

		for time.Now().Before(deadline) {
			time.Sleep(checkInterval)
			State.mu.RLock()
			s, exists := State.Services[targetNode]
			if exists {
				if s.LastIngestTime.After(start) && len(s.ObservedSignals) > 0 {
					postActionTelemetry = true
				}
				finalMetrics = map[string]interface{}{
					"cpu":       s.CPU,
					"memory":    s.Memory,
					"latency":   s.Latency,
					"errorRate": s.ErrorRate,
					"status":    s.Status,
					"replicas":  s.Replicas,
				}
				cpuFresh := s.SignalLastSeen["cpu"].After(start)
				memoryFresh := s.SignalLastSeen["memory"].After(start)
				errorFresh := s.SignalLastSeen["error_rate"].After(start)
				latencyFresh := s.SignalLastSeen["latency"].After(start)
				cacheMissFresh := s.SignalLastSeen["cache_miss_rate"].After(start)
				dbWaitFresh := s.SignalLastSeen["db_wait"].After(start)
				normAct := NormalizeActionType(actType)
				healthEvidence := errorFresh || latencyFresh || (memoryRestart && memoryFresh) || (normAct == "RESTART" && (cpuFresh || memoryFresh)) || (normAct == "FLUSH_CACHE" && cacheMissFresh) || (normAct == "INCREASE_POOL" && dbWaitFresh)
				verificationLimits := getIncidentGateConfig()
				errorOK := !errorFresh || s.ErrorRate <= verificationLimits.ErrorThreshold
				latencyOK := !latencyFresh || s.Latency <= verificationLimits.LatencyThreshold
				memoryOK := !memoryRestart || memoryLeakRestartHealthy(s, start, memoryLimit)
				actionSpecificOK := true
				switch normAct {
				case "FLUSH_CACHE":
					actionSpecificOK = cacheMissFresh && s.CacheMiss <= verificationLimits.CacheMissThreshold
				case "INCREASE_POOL":
					actionSpecificOK = dbWaitFresh && s.DBWait <= verificationLimits.DBWaitThreshold
				}
				if healthEvidence && s.LastIngestTime.After(start) {
					bucketSec := int64(getEnvInt("AEGIS_VERIFICATION_BUCKET_SEC", 10))
					if bucketSec <= 0 {
						bucketSec = 10
					}
					bucket := s.LastIngestTime.Unix() / bucketSec
					serviceReachable := s.Status != "offline" && s.Status != "failed" && s.Status != "unknown"
					windowHealthy := s.DataStatus == "fresh" && serviceReachable && !isMetricBreached(s, verificationLimits) && errorOK && latencyOK && memoryOK && actionSpecificOK
					if normAct == "SCALE_UP" || normAct == "SCALE" {
						replicasFresh := s.SignalLastSeen["replicas"].After(start)
						// SCALE_UP must not require traffic (RPS > 0) when the service is idle.
						scaleObserved := replicasFresh && s.Replicas >= scaleTarget
						trafficReachedScaledReplica = trafficReachedScaledReplica || scaleObserved
						windowHealthy = windowHealthy && scaleObserved
					}
					windowResults[bucket] = windowHealthy
					if hasThreeHealthyVerificationWindows(windowResults) {
						verified = true
						State.mu.RUnlock()
						break
					}
				}
			}
			State.mu.RUnlock()
		}

		duration := time.Since(start)
		durationMs := duration.Milliseconds()
		if durationMs <= 0 {
			durationMs = 1
		}
		var durationStr string
		if duration < time.Second {
			durationStr = fmt.Sprintf("%.2fs", duration.Seconds())
			if durationStr == "0.00s" {
				durationStr = "0.01s"
			}
		} else {
			durationStr = fmt.Sprintf("%.1fs", duration.Seconds())
		}

		status := "Verified"
		var escalatedAction string
		riskAfter := riskBefore
		if verified {
			riskAfter = ComputePredictionOutput().FailureProbability
		}

		if !verified {
			status = "Unverified"
			if strings.EqualFold(NormalizeActionType(actType), "SCALE_UP") && !trafficReachedScaledReplica {
				status = "Unsupported"
			}
			if postActionTelemetry && hasFreshHealthSignal(targetNode, start) {
				if status != "Unsupported" {
					status = "Ineffective"
				}
			}
			riskAfter = riskBefore

			if postActionTelemetry {
				family := "cpu_saturation"
				for fam, esc := range FaultFamilyEscalations {
					if esc.Primary == NormalizeActionType(actType) {
						family = fam
						break
					}
				}
				if esc, ok := FaultFamilyEscalations[family]; ok {
					escalatedAction = esc.Secondary
				}
			}

			State.mu.Lock()
			State.Alerts = append(State.Alerts, LiveAlert{
				ID:          fmt.Sprintf("alert-esc-%d", time.Now().UnixNano()),
				Timestamp:   time.Now().Format("15:04:05"),
				ServiceID:   targetNode,
				ServiceName: tName,
				Severity:    map[bool]string{true: "critical", false: "warning"}[postActionTelemetry],
				Message:     fmt.Sprintf("REMEDIATION %s: Action '%s' on %s has no successful verification evidence. Operator review required. Suggested follow-up: %s", status, actType, tName, escalatedAction),
				Resolved:    false,
			})
			State.mu.Unlock()
		}

		completedAt := time.Now().UTC()
		updateExec := &storage.RecoveryExecution{
			ID:              pID,
			Status:          status,
			DurationMs:      durationMs,
			DurationStr:     durationStr,
			MetricsAfter:    finalMetrics,
			RiskAfter:       riskAfter,
			EscalatedAction: escalatedAction,
			CompletedAt:     &completedAt,
		}
		if store := GetAuthStore(); store != nil {
			_ = store.UpdateRecoveryExecution(context.Background(), updateExec)
			appendRecoveryVerificationAudit(store, pID, targetNode, status)
		}
		Safety.CompleteDispatch(pID)

		State.mu.Lock()
		histItem := RecoveryHistoryItem{
			ID:            fmt.Sprintf("rec-hist-%d", time.Now().UnixNano()),
			Timestamp:     time.Now().Format("15:04:05"),
			ActionTitle:   aTitle,
			TargetService: tName,
			Status:        status,
			Duration:      durationStr,
			RiskBefore:    riskBefore,
			RiskAfter:     riskAfter,
		}
		State.RecoveryHistory = append([]RecoveryHistoryItem{histItem}, State.RecoveryHistory...)
		State.Logs = append(State.Logs, LogEntry{
			ID:          fmt.Sprintf("log-verify-%d", time.Now().UnixNano()),
			Timestamp:   time.Now().Format("15:04:05"),
			ServiceID:   targetNode,
			ServiceName: tName,
			Level:       "INFO",
			Message:     fmt.Sprintf("RECOVERY VERIFICATION [%s]: %s on %s completed in %s. Risk: %.1f%% -> %.1f%%", status, actType, tName, durationStr, riskBefore, riskAfter),
		})
		State.mu.Unlock()
	}(planID, targetID, actionType, actionTitle, svcName, rBefore)
}

func hasFreshHealthSignal(serviceID string, after time.Time) bool {
	State.mu.RLock()
	defer State.mu.RUnlock()
	svc := State.Services[serviceID]
	return svc != nil && (svc.SignalLastSeen["error_rate"].After(after) || svc.SignalLastSeen["latency"].After(after) || svc.SignalLastSeen["memory"].After(after))
}

func hasThreeHealthyVerificationWindows(windows map[int64]bool) bool {
	for bucket := range windows {
		if windows[bucket] && windows[bucket+1] && windows[bucket+2] {
			return true
		}
	}
	return false
}

const (
	verificationBucketDuration = 10 * time.Second
	minimumHealthyBuckets      = 3
)

func memoryLeakVerificationWindow(requested time.Duration) time.Duration {
	minimum := time.Duration(minimumHealthyBuckets) * verificationBucketDuration
	if requested < minimum {
		return minimum
	}
	return requested
}

func memoryLeakLimitForService(serviceID string, assessments []MemoryLeakAssessment) float64 {
	for _, assessment := range assessments {
		if assessment.ServiceID == serviceID && assessment.Limit > 0 {
			return assessment.Limit
		}
	}
	return detectionRule(serviceID, "memory_usage", 0).Threshold
}

func memoryLeakRestartHealthy(svc *Microservice, after time.Time, limit float64) bool {
	return limit > 0 && svc != nil && svc.SignalLastSeen["memory"].After(after) && svc.Memory < limit
}

func persistedRecoveryCooldown(ctx context.Context, store storage.Store, serviceID string, now time.Time, cooldown time.Duration) bool {
	if store == nil || cooldown <= 0 {
		return false
	}
	executions, err := store.ListRecoveryExecutions(ctx, 500)
	if err != nil {
		return false
	}
	for _, execution := range executions {
		if execution == nil || execution.TargetServiceID != serviceID || execution.StartedAt.IsZero() || now.Sub(execution.StartedAt) >= cooldown {
			continue
		}
		switch strings.ToLower(execution.Status) {
		case "dispatching", "verifying", "verified", "ineffective", "unverified", "failed", "unsupported":
			return true
		}
	}
	return false
}

func appendRecoveryVerificationAudit(store storage.Store, planID, targetID, status string) {
	_ = store.AppendAuditLog(context.Background(), &storage.AuditLogEntry{
		Timestamp: time.Now().UTC(), ActorID: "system", ActorEmail: "aegis-verification@system.internal",
		ActorRole: "system", Action: "recovery.verify", TargetServiceID: targetID,
		ApprovalStatus: "RECORDED", Payload: "plan_id: " + planID, ResultStatus: strings.ToUpper(status),
	})
}

type ExecuteRecoveryRequest struct {
	ActionID        string            `json:"actionId"`
	TargetServiceID string            `json:"targetServiceId,omitempty"`
	ActionType      string            `json:"actionType,omitempty"`
	DryRun          bool              `json:"dryRun,omitempty"`
	IdempotencyKey  string            `json:"idempotencyKey,omitempty"`
	Parameters      map[string]string `json:"parameters,omitempty"`
}

func recoveryPayloadDigest(targetID, actionType string, params map[string]string) string {
	encoded, _ := json.Marshal(params)
	h := sha256.Sum256([]byte(targetID + "\x00" + NormalizeActionType(actionType) + "\x00" + string(encoded)))
	return hex.EncodeToString(h[:])
}

func GetRecommendationsHandler(w http.ResponseWriter, r *http.Request) {
	State.mu.RLock()
	recs := State.LatestRecommendations
	State.mu.RUnlock()

	// If no cached Python recommendations yet, trigger prediction evaluation
	if len(recs) == 0 {
		pred := ComputePredictionOutput()
		recs = pred.RecommendedActions
	}

	if recs == nil {
		recs = make([]RecoveryAction, 0)
	}
	recs = append(recs, applicationRecoveryRecommendations(r)...)

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(recs)
}

func applicationRecoveryRecommendations(r *http.Request) []RecoveryAction {
	store := GetAuthStore()
	if store == nil {
		return nil
	}
	apps, err := store.ListApplications(r.Context(), "")
	if err != nil {
		return nil
	}
	out := make([]RecoveryAction, 0)
	for _, app := range apps {
		actions, listErr := store.ListQueuedActions(r.Context(), app.ID, []string{"PROPOSED", "APPROVED", "DISPATCHED"})
		if listErr != nil {
			continue
		}
		for _, action := range actions {
			evidence := make([]ActionEvidence, 0, len(action.Evidence))
			for metric, raw := range action.Evidence {
				if value, ok := raw.(float64); ok {
					evidence = append(evidence, ActionEvidence{Metric: metric, Value: value})
				}
			}
			out = append(out, RecoveryAction{
				ID: action.ID, Title: strings.ReplaceAll(action.Action, "_", " "),
				Description:     "Application action for " + action.ServiceID,
				TargetServiceID: app.ID + "/" + action.ServiceID, Target: action.ServiceID,
				ActionType: strings.ToLower(action.Action), Status: strings.ToLower(action.State),
				RiskLevel: action.RiskLevel, Risk: action.RiskLevel,
				RequiresApproval: action.State == "PROPOSED", Evidence: evidence,
				ExpectedEffect: action.ExpectedEffect, ETASeconds: action.ETASeconds,
			})
		}
	}
	return out
}

func ExecuteRecoveryHandler(w http.ResponseWriter, r *http.Request) {
	var req ExecuteRecoveryRequest
	_ = json.NewDecoder(r.Body).Decode(&req)

	// Idempotency Key check: support header or payload
	idempotencyKey := strings.TrimSpace(r.Header.Get("Idempotency-Key"))
	if idempotencyKey == "" {
		idempotencyKey = strings.TrimSpace(req.IdempotencyKey)
	}

	if idempotencyKey != "" {
		store := GetAuthStore()
		if store != nil {
			existingExec, err := store.GetRecoveryExecutionByIdempotencyKey(r.Context(), idempotencyKey)
			if err == nil && existingExec != nil {
				w.Header().Set("Content-Type", "application/json")
				_ = json.NewEncoder(w).Encode(map[string]interface{}{
					"idempotent":       true,
					"idempotentReplay": true,
					"actionId":         existingExec.ActionID,
					"planId":           existingExec.PlanID,
					"status":           existingExec.Status,
					"targetServiceId":  existingExec.TargetServiceID,
					"actionType":       existingExec.ActionType,
					"riskLevel":        existingExec.RiskLevel,
					"riskScore":        existingExec.RiskScore,
					"requiresApproval": existingExec.RequiresApproval,
					"duration":         existingExec.DurationStr,
					"metricsBefore":    existingExec.MetricsBefore,
					"metricsAfter":     existingExec.MetricsAfter,
					"riskBefore":       existingExec.RiskBefore,
					"riskAfter":        existingExec.RiskAfter,
					"message":          "Idempotent replay: returning previously recorded execution result.",
				})
				return
			}
		}
	}

	// Dry run support via header or payload
	if r.Header.Get("X-Dry-Run") == "true" {
		req.DryRun = true
	}

	// Pre-recovery prediction to derive real baseline risk
	predBefore := ComputePredictionOutput()

	targetID := req.TargetServiceID
	State.mu.RLock()
	// If targetServiceId not provided directly, parse from actionId if format is rec-action-nodeId
	if targetID == "" && len(req.ActionID) > 4 {
		for id := range State.Services {
			if len(req.ActionID) >= len(id) && req.ActionID[len(req.ActionID)-len(id):] == id {
				targetID = id
				break
			}
		}
	}

	svc, exists := State.Services[targetID]
	rec, hasRecord := State.ApprovedRecords[req.ActionID]
	isApproved := hasRecord
	State.mu.RUnlock()

	if !exists || svc == nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"error": fmt.Sprintf("Service '%s' not found in active topology", targetID),
		})
		return
	}

	// Resolve action type
	actionType := req.ActionType
	if actionType == "" {
		if strings.Contains(req.ActionID, "reroute") {
			actionType = "reroute_traffic"
		} else if strings.Contains(req.ActionID, "restart") {
			actionType = "restart"
		} else if strings.Contains(req.ActionID, "scale") {
			actionType = "scale"
		} else if strings.Contains(req.ActionID, "flush_cache") {
			actionType = "flush_cache"
		} else if strings.Contains(req.ActionID, "increase_pool") {
			actionType = "increase_pool"
		} else if strings.Contains(req.ActionID, "kill_blocking_query") {
			actionType = "kill_blocking_query"
		} else if strings.Contains(req.ActionID, "failover") {
			actionType = "failover"
		} else if strings.Contains(req.ActionID, "circuit_break") {
			actionType = "circuit_break"
		}
	}

	if actionType == "" {
		// Look up in LatestRecommendations from Python decision engine
		State.mu.RLock()
		for _, recItem := range State.LatestRecommendations {
			if recItem.ID == req.ActionID || recItem.TargetServiceID == targetID {
				actionType = recItem.ActionType
				break
			}
		}
		State.mu.RUnlock()
	}
	if actionType == "" && predBefore.RecommendedActionID != "" && predBefore.RecommendedActionID != "act-none" {
		for _, recItem := range predBefore.RecommendedActions {
			if recItem.TargetServiceID == targetID {
				actionType = recItem.ActionType
				break
			}
		}
	}
	if actionType == "" {
		LogAudit(r, "recovery.disallowed", targetID, "REJECTED", "", "action type unresolved", "BLOCKED", "Recovery must reference a known action recommendation")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"error":  "action type is required and must match a known recovery recommendation",
			"status": "rejected",
		})
		return
	}

	// Fail closed: recovery requires an explicitly configured registry binding
	// and an allowlist. Discovery never grants execution capability.
	store := GetAuthStore()
	if store == nil {
		http.Error(w, "recovery registry unavailable", http.StatusServiceUnavailable)
		return
	}
	regSvc, regErr := store.GetService(r.Context(), targetID)
	if regErr != nil || regSvc == nil {
		LogAudit(r, "recovery.disallowed", targetID, "REJECTED", "", "registry service missing", "BLOCKED", "No owner-managed recovery policy exists for this service")
		http.Error(w, "no owner-managed recovery policy exists for this service", http.StatusConflict)
		return
	}
	mode := strings.ToLower(strings.TrimSpace(regSvc.MonitoringMode))
	policyRequiresApproval := mode == "recommend"
	if mode != "recommend" && mode != "auto_remediate" {
		LogAudit(r, "recovery.disallowed", targetID, "REJECTED", "", fmt.Sprintf("action: %s, mode: %s", actionType, regSvc.MonitoringMode), "BLOCKED", "Service is not enabled for recovery")
		http.Error(w, "service monitoring mode does not permit recovery execution", http.StatusForbidden)
		return
	}
	if regSvc.RecoveryBinding == nil || strings.TrimSpace(regSvc.RecoveryBinding.Target) == "" {
		LogAudit(r, "recovery.disallowed", targetID, "REJECTED", "", fmt.Sprintf("action: %s", actionType), "BLOCKED", "Service has no recovery binding")
		http.Error(w, "service has no recovery binding", http.StatusConflict)
		return
	}
	executorType := strings.ToLower(strings.TrimSpace(regSvc.RecoveryBinding.Executor))
	if executorType == "" {
		if strings.EqualFold(strings.TrimSpace(regSvc.RecoveryBinding.Runtime), "kubernetes") {
			http.Error(w, "recovery runtime is unsupported; configure a webhook executor", http.StatusNotImplemented)
			return
		}
		executorType = "webhook"
	}
	if executorType == "docker" && os.Getenv("AEGIS_ENABLE_DOCKER_EXECUTOR") != "true" {
		http.Error(w, "docker recovery executor is disabled; configure a webhook executor", http.StatusNotImplemented)
		return
	}
	if executorType != "webhook" && executorType != "docker" && executorType != "agent" {
		http.Error(w, "recovery executor is unsupported", http.StatusNotImplemented)
		return
	}
	regSvc.RecoveryBinding.Executor = executorType
	if len(regSvc.RecoveryBinding.AllowedActions) == 0 {
		http.Error(w, "recovery binding must explicitly allow at least one action", http.StatusConflict)
		return
	}
	normalizedAction := strings.ToLower(NormalizeActionType(actionType))
	allowed := false
	for _, boundAction := range regSvc.RecoveryBinding.AllowedActions {
		if strings.ToLower(NormalizeActionType(boundAction)) == normalizedAction {
			allowed = true
			break
		}
	}
	if !allowed {
		LogAudit(r, "recovery.disallowed", targetID, "REJECTED", "", fmt.Sprintf("action: %s", actionType), "BLOCKED", "Action not in allowed_actions")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotImplemented)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "unsupported", "error": fmt.Sprintf("action %q is not supported by the service recovery binding", actionType)})
		return
	}
	if strings.EqualFold(NormalizeActionType(actionType), "SCALE_UP") {
		maxReplicas := regSvc.MaxReplicas
		if maxReplicas <= 0 {
			maxReplicas = svc.MaxReplicas
		}
		requested := svc.Replicas + 1
		if raw := strings.TrimSpace(req.Parameters["replicas"]); raw != "" {
			if parsed, parseErr := strconv.Atoi(raw); parseErr == nil {
				requested = parsed
			}
		}
		if maxReplicas <= svc.Replicas || requested <= svc.Replicas || requested > maxReplicas {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusNotImplemented)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "unsupported", "error": "scale request exceeds the service replica limit", "replicas": svc.Replicas, "maxReplicas": maxReplicas})
			return
		}
		if req.Parameters == nil {
			req.Parameters = make(map[string]string)
		}
		req.Parameters["replicas"] = strconv.Itoa(requested)
	}
	executionTarget := strings.TrimSpace(regSvc.RecoveryBinding.Target)
	// Single Source of Truth: evaluate Risk & Approval Policy
	assessment := AssessPolicy(actionType, targetID)
	riskLevel := assessment.RiskLevel
	riskScore := assessment.RiskScore
	requiresApproval := assessment.RequiresApproval || policyRequiresApproval
	if !req.DryRun {
		switch NormalizeActionType(actionType) {
		case "RESTART", "SCALE", "SCALE_UP", "REROUTE_TRAFFIC", "FLUSH_CACHE", "INCREASE_POOL", "ISOLATE", "KILL_BLOCKING_QUERY", "FAILOVER", "CIRCUIT_BREAK":
		default:
			http.Error(w, "recovery action has no configured executor integration", http.StatusNotImplemented)
			return
		}
	}

	// 1. Safety Limits Enforcement (Cooldown, Concurrent limit, Blast-radius budget)
	if !req.DryRun {
		if persistedRecoveryCooldown(r.Context(), GetAuthStore(), targetID, time.Now(), Safety.GetServiceCooldown()) {
			http.Error(w, `{"error":"service is in the persisted recovery cooldown"}`, http.StatusTooManyRequests)
			return
		}
		if err := Safety.CanExecute(targetID, assessment.BlastRadiusSize); err != nil {
			LogAudit(r, "recovery.safety_limit", targetID, riskLevel, "", fmt.Sprintf("action: %s", actionType), "BLOCKED", err.Error())
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusTooManyRequests)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error":                err.Error(),
				"cooldownRemainingSec": assessment.CooldownRemainingSec,
			})
			return
		}
	}

	// 2. Server-side RBAC: High-risk execution strictly requires admin privileges
	caller := GetCaller(r)
	if caller != nil && riskLevel == "HIGH" && caller.Role != storage.RoleAdmin {
		LogAudit(r, "recovery.execute", targetID, riskLevel, "", fmt.Sprintf("action: %s", actionType), "BLOCKED", "Executing high-risk action requires admin privileges")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"error":     fmt.Sprintf("Forbidden: executing high-risk action '%s' on %s requires admin privileges", actionType, targetID),
			"riskLevel": riskLevel,
		})
		return
	}

	// 3. Dry-Run Mode (Simulation without side-effects)
	if req.DryRun {
		LogAudit(r, "recovery.dry_run", targetID, riskLevel, fmt.Sprintf("%v", isApproved), fmt.Sprintf("action: %s", actionType), "SUCCESS", "")
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":          true,
			"dryRun":           true,
			"actionId":         req.ActionID,
			"targetServiceId":  targetID,
			"actionType":       actionType,
			"riskLevel":        riskLevel,
			"riskScore":        riskScore,
			"requiresApproval": requiresApproval,
			"blastRadius":      assessment.BlastRadius,
			"blastRadiusSize":  assessment.BlastRadiusSize,
			"criticality":      assessment.TargetTier,
			"justification":    assessment.Justification,
			"message":          "Dry-run simulation completed. Policy validated without dispatching changes.",
		})
		return
	}

	// 4. Approval Gate: Policy-governed approval check
	if requiresApproval && !isApproved {
		if store := GetAuthStore(); store != nil {
			_ = store.CreateRecoveryExecution(r.Context(), &storage.RecoveryExecution{
				ID: req.ActionID, PlanID: req.ActionID, ActionID: req.ActionID, ActionType: actionType,
				TargetServiceID: targetID, Status: "Pending", RiskLevel: riskLevel, RiskScore: riskScore,
				RequiresApproval: true, StartedAt: time.Now().UTC(),
			})
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"error":            fmt.Sprintf("Action '%s' on %s requires a separate approval before execution (risk level: %s)", actionType, targetID, riskLevel),
			"requiresApproval": true,
			"riskLevel":        riskLevel,
			"riskScore":        riskScore,
			"actionId":         req.ActionID,
			"targetServiceId":  targetID,
			"justification":    assessment.Justification,
		})
		return
	}

	// Verify target and action bindings if recorded
	if hasRecord {
		if rec.TargetServiceID != "" && rec.TargetServiceID != targetID {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error": fmt.Sprintf("Approval authorization mismatch: token bound to '%s' cannot be executed on '%s'", rec.TargetServiceID, targetID),
			})
			return
		}
		if rec.ExpiresAt.IsZero() || !rec.ExpiresAt.After(time.Now()) || rec.PayloadDigest == "" || rec.PayloadDigest != recoveryPayloadDigest(targetID, actionType, req.Parameters) {
			http.Error(w, `{"error":"approval is expired or does not match the action payload"}`, http.StatusForbidden)
			return
		}
		if caller != nil && strings.EqualFold(strings.TrimSpace(caller.Email), strings.TrimSpace(rec.Approver)) {
			http.Error(w, `{"error":"approver cannot execute their own recovery approval"}`, http.StatusForbidden)
			return
		}
		if rec.ActionType != "" && actionType != "" && !strings.EqualFold(NormalizeActionType(rec.ActionType), NormalizeActionType(actionType)) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error": fmt.Sprintf("Approval authorization mismatch: token bound to '%s' cannot be executed for action '%s'", rec.ActionType, actionType),
			})
			return
		}
	}

	approverName := "Authorized Operator"
	if authUser, err := GetUserFromRequest(r); err == nil && authUser != nil {
		approverName = authUser.Email
	} else if hasRecord && rec.Approver != "" {
		approverName = rec.Approver
	}

	State.mu.Lock()
	// Consume approval token upon execution
	if req.ActionID != "" {
		delete(State.ApprovedPlans, req.ActionID)
		delete(State.ApprovedRecords, req.ActionID)
	}

	svc, exists = State.Services[targetID]
	if !exists {
		State.mu.Unlock()
		http.Error(w, `{"error":"No service to remediate"}`, http.StatusBadRequest)
		return
	}

	now := time.Now()
	// nowTime := now.Format("15:04:05")
	planID := fmt.Sprintf("plan-exec-%d", now.UnixNano())

	// Capture metrics before remediation
	metricsBefore := map[string]interface{}{
		"cpu":       svc.CPU,
		"memory":    svc.Memory,
		"latency":   svc.Latency,
		"errorRate": svc.ErrorRate,
		"status":    svc.Status,
		"replicas":  svc.Replicas,
	}
	if req.Parameters != nil && req.Parameters["replicas"] != "" {
		metricsBefore["target_replicas"] = req.Parameters["replicas"]
	}

	// Register in-flight action with Safety limits manager
	Safety.RegisterDispatch(planID, targetID, actionType, assessment.BlastRadiusSize)

	// Persist initial execution record in storage
	execRecord := &storage.RecoveryExecution{
		ID:               planID,
		PlanID:           planID,
		ActionID:         req.ActionID,
		ActionType:       actionType,
		TargetServiceID:  targetID,
		Status:           "Dispatching",
		RiskLevel:        riskLevel,
		RiskScore:        riskScore,
		RequiresApproval: requiresApproval,
		Approver:         approverName,
		DryRun:           false,
		IdempotencyKey:   idempotencyKey,
		DurationMs:       0,
		DurationStr:      "0.0s",
		MetricsBefore:    metricsBefore,
		RiskBefore:       predBefore.FailureProbability,
		StartedAt:        now.UTC(),
	}
	if store := GetAuthStore(); store != nil {
		_ = store.CreateRecoveryExecution(r.Context(), execRecord)
	}

	// Dispatch is not proof of recovery. Keep observed health untouched until
	// fresh post-action telemetry verifies it.
	statusBeforeDispatch := svc.Status
	if svc.Status != "healthy" {
		svc.Status = "remediating"
	}

	actionTitle := fmt.Sprintf("Remediation: %s on %s", actionType, svc.Name)
	svcName := svc.Name
	replicasBefore := svc.Replicas
	recoveryBinding := *regSvc.RecoveryBinding
	plainBinding, decryptErr := storage.DecryptRecoveryBinding(&recoveryBinding)
	if decryptErr != nil {
		State.mu.Unlock()
		http.Error(w, "recovery credential could not be decrypted", http.StatusInternalServerError)
		return
	}
	recoveryBinding = *plainBinding

	State.mu.Unlock()

	// Dispatch webhook actions from the gateway after the approval gate. The
	// target service remains outside Aegis; no local Docker or host access is
	// required for the default executor.
	if strings.EqualFold(strings.TrimSpace(recoveryBinding.Executor), "agent") {
		agentServiceID := strings.TrimSpace(recoveryBinding.AgentServiceID)
		if agentServiceID == "" {
			agentServiceID = targetID
		}
		queued, queueErr := QueueApprovedRecoveryAction(r.Context(), GetAuthStore(), planID, req.ActionID, targetID, actionType, recoveryBinding.AgentAppID, agentServiceID, approverName, req.Parameters)
		if queueErr != nil {
			completedAt := time.Now().UTC()
			if store := GetAuthStore(); store != nil {
				_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: "Failed", ErrorMessage: queueErr.Error(), CompletedAt: &completedAt})
			}
			Safety.CompleteDispatch(planID)
			State.mu.Lock()
			if current := State.Services[targetID]; current != nil && current.Status == "remediating" {
				current.Status = statusBeforeDispatch
			}
			State.mu.Unlock()
			http.Error(w, fmt.Sprintf(`{"error":%q,"status":"agent_queue_failed","actionId":%q}`, queueErr.Error(), req.ActionID), http.StatusConflict)
			return
		}
		if store := GetAuthStore(); store != nil {
			_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: "Queued"})
			_ = store.AppendAuditLog(r.Context(), &storage.AuditLogEntry{
				Timestamp: time.Now().UTC(), ActorID: approverName, ActorEmail: approverName,
				ActorRole: "operator", Action: "recovery.agent.queue", TargetServiceID: targetID,
				ApprovalStatus: "APPROVED", Payload: fmt.Sprintf("action_id=%s app_id=%s app_service_id=%s", queued.ID, queued.AppID, queued.ServiceID),
				ResultStatus: "QUEUED",
			})
		}
		Safety.CompleteDispatch(planID)
		State.mu.Lock()
		if current := State.Services[targetID]; current != nil && current.Status == "remediating" {
			current.Status = statusBeforeDispatch
		}
		State.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"accepted": true, "actionId": req.ActionID, "queuedActionId": queued.ID, "planId": planID, "targetServiceId": targetID,
			"appId": queued.AppID, "agentServiceId": queued.ServiceID, "status": "Queued", "requiresApproval": true,
			"message": "Approved recovery action queued for an outbound-polling agent; execution awaits its signed result.",
		})
		return
	}
	if strings.EqualFold(strings.TrimSpace(recoveryBinding.Executor), "webhook") {
		result, executeErr := recoveryexecutor.NewWebhookExecutor(nil).Execute(r.Context(), recoveryexecutor.Action{
			ID: req.ActionID, Type: actionType, Parameters: req.Parameters, DryRun: req.DryRun,
		}, recoveryexecutor.Node{
			ID: targetID, Executor: recoveryBinding.Executor, BaseURL: recoveryBinding.BaseURL,
			AuthToken: recoveryBinding.AuthToken, Replicas: svc.Replicas,
		})
		if store := GetAuthStore(); store != nil {
			_ = store.AppendAuditLog(r.Context(), &storage.AuditLogEntry{
				Timestamp: time.Now().UTC(), ActorID: approverName, ActorEmail: approverName,
				ActorRole: "operator", Action: "recovery.webhook", TargetServiceID: targetID,
				ApprovalStatus: fmt.Sprintf("%v", isApproved), Payload: fmt.Sprintf("action=%s request=%s response_status=%d response=%q latency_ms=%d", actionType, result.Request, result.StatusCode, result.Response, result.Latency.Milliseconds()),
				ResultStatus: map[bool]string{true: "SUCCESS", false: "FAILED"}[executeErr == nil],
				ErrorMessage: errorString(executeErr),
			})
		}
		if executeErr != nil {
			completedAt := time.Now().UTC()
			persistedStatus := "Failed"
			if result.StatusCode == http.StatusNotImplemented || strings.Contains(strings.ToLower(executeErr.Error()), "unsupported") {
				persistedStatus = "Unsupported"
			}
			if store := GetAuthStore(); store != nil {
				_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: persistedStatus, ErrorMessage: executeErr.Error(), CompletedAt: &completedAt})
			}
			Safety.CompleteDispatch(planID)
			State.mu.Lock()
			if current := State.Services[targetID]; current != nil && current.Status == "remediating" {
				current.Status = statusBeforeDispatch
			}
			State.mu.Unlock()
			statusCode := http.StatusBadGateway
			errStatus := "failed"
			if result.StatusCode == http.StatusNotImplemented || strings.Contains(strings.ToLower(executeErr.Error()), "unsupported") {
				statusCode = http.StatusNotImplemented
				errStatus = "unsupported"
			} else if result.StatusCode == http.StatusUnauthorized || result.StatusCode == http.StatusForbidden {
				statusCode = http.StatusUnauthorized
			} else if errors.Is(executeErr, context.DeadlineExceeded) || errors.Is(r.Context().Err(), context.DeadlineExceeded) {
				statusCode = http.StatusGatewayTimeout
			}
			http.Error(w, fmt.Sprintf(`{"error":%q,"status":%q,"actionId":%q}`, executeErr.Error(), errStatus, req.ActionID), statusCode)
			return
		}
		if store := GetAuthStore(); store != nil {
			_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: "Verifying"})
		}
	} else if flag.Lookup("test.v") == nil || os.Getenv("RECOVERY_ENGINE_URL") != "" {
		// Legacy Docker execution is retained only when explicitly configured.
		recEngineURL := strings.TrimSpace(os.Getenv("RECOVERY_ENGINE_URL"))
		if recEngineURL == "" {
			recEngineURL = "http://localhost:8092"
		}
		planPayload, _ := json.Marshal(map[string]interface{}{
			"plan_id": planID, "risk_level": riskLevel, "risk_score": riskScore,
			"steps": []map[string]interface{}{{
				"action_id": fmt.Sprintf("act-%d", time.Now().UnixNano()), "action_type": actionType,
				"target_node": executionTarget, "execution_order": 1, "parameters": req.Parameters,
			}},
		})
		client, clientErr := httpsecurity.Client(3 * time.Second)
		if clientErr != nil {
			LogAudit(r, "recovery.dispatch", targetID, riskLevel, "", "internal recovery transport unavailable", "FAILED", "internal TLS configuration error")
			return
		}
		outboundReq, requestErr := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/plan/submit", recEngineURL), bytes.NewBuffer(planPayload))
		var resp *http.Response
		dispatchErr := requestErr
		if dispatchErr == nil {
			outboundReq.Header.Set("Content-Type", "application/json")
			outboundReq.Header.Set("X-Aegis-Recovery-Token", os.Getenv("AEGIS_RECOVERY_TOKEN"))
			resp, dispatchErr = client.Do(outboundReq)
		}
		if dispatchErr == nil {
			var ack struct {
				Status string `json:"status"`
			}
			if resp.StatusCode >= 200 && resp.StatusCode < 300 {
				dispatchErr = json.NewDecoder(resp.Body).Decode(&ack)
			}
			if resp.StatusCode < 200 || resp.StatusCode >= 300 {
				dispatchErr = fmt.Errorf("recovery engine returned HTTP %d", resp.StatusCode)
			}
			_ = resp.Body.Close()
			if dispatchErr == nil && ack.Status == "held_for_approval" {
				if !isApproved {
					dispatchErr = fmt.Errorf("recovery engine requires approval")
				} else {
					approveBody, _ := json.Marshal(map[string]string{"plan_id": planID, "approved_by": approverName})
					approveReq, err := http.NewRequest(http.MethodPost, fmt.Sprintf("%s/plan/approve", recEngineURL), bytes.NewBuffer(approveBody))
					if err == nil {
						approveReq.Header.Set("Content-Type", "application/json")
						approveReq.Header.Set("X-Aegis-Recovery-Token", os.Getenv("AEGIS_RECOVERY_TOKEN"))
					}
					var approveResp *http.Response
					if err == nil {
						approveResp, err = client.Do(approveReq)
					}
					if err != nil {
						dispatchErr = err
					} else {
						var approveAck struct {
							Status string `json:"status"`
						}
						if approveResp.StatusCode < 200 || approveResp.StatusCode >= 300 {
							dispatchErr = fmt.Errorf("recovery engine approval returned HTTP %d", approveResp.StatusCode)
						} else {
							dispatchErr = json.NewDecoder(approveResp.Body).Decode(&approveAck)
						}
						_ = approveResp.Body.Close()
						if dispatchErr == nil && approveAck.Status != "approved_and_executed" {
							dispatchErr = fmt.Errorf("recovery engine approval ended in %q", approveAck.Status)
						}
					}
				}
			}
		}
		if dispatchErr != nil {
			completedAt := time.Now().UTC()
			if store := GetAuthStore(); store != nil {
				_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: "Failed", CompletedAt: &completedAt})
			}
			Safety.CompleteDispatch(planID)
			State.mu.Lock()
			if current := State.Services[targetID]; current != nil && current.Status == "remediating" {
				current.Status = statusBeforeDispatch
			}
			State.mu.Unlock()
			LogAudit(r, "recovery.dispatch", targetID, riskLevel, "", fmt.Sprintf("action: %s, plan_id: %s", actionType, planID), "FAILED", dispatchErr.Error())
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadGateway)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error":           "recovery engine dispatch failed; no action was executed",
				"actionId":        req.ActionID,
				"targetServiceId": targetID,
				"status":          "failed",
			})
			return
		}
		if store := GetAuthStore(); store != nil {
			_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: planID, Status: "Verifying"})
		}
	}

	// 5. Asynchronous Real Telemetry Verification Window (Replacing fake verify)
	startRecoveryVerification(planID, req.ActionID, targetID, actionType, actionTitle, svcName, predBefore.FailureProbability, replicasBefore, req.Parameters, predBefore.MemoryLeaks)

	auditType := "Autonomous Execution"
	if isApproved {
		auditType = fmt.Sprintf("Human-Approved by %s", approverName)
	}

	LogAudit(r, "recovery.execute", targetID, riskLevel, fmt.Sprintf("%v", isApproved), fmt.Sprintf("action: %s, plan_id: %s", actionType, planID), "DISPATCHED", "")

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":          false,
		"accepted":         true,
		"status":           "Verifying",
		"actionId":         req.ActionID,
		"planId":           planID,
		"targetServiceId":  targetID,
		"actionType":       actionType,
		"riskLevel":        riskLevel,
		"riskScore":        riskScore,
		"requiresApproval": requiresApproval,
		"approvalType":     auditType,
		"metricsBefore":    metricsBefore,
		"message":          "Recovery action dispatched; telemetry verification window in progress.",
	})
}

func GetRecoveryHistoryHandler(w http.ResponseWriter, r *http.Request) {
	// First check database storage for persisted executions
	if store := GetAuthStore(); store != nil {
		executions, err := store.ListRecoveryExecutions(r.Context(), 50)
		if err == nil && len(executions) > 0 {
			items := make([]RecoveryHistoryItem, 0, len(executions))
			for _, e := range executions {
				items = append(items, RecoveryHistoryItem{
					ID:            e.ID,
					Timestamp:     e.StartedAt.Format("15:04:05"),
					ActionTitle:   fmt.Sprintf("Remediation: %s on %s", e.ActionType, e.TargetServiceID),
					TargetService: e.TargetServiceID,
					Status:        e.Status,
					Duration:      e.DurationStr,
					RiskBefore:    e.RiskBefore,
					RiskAfter:     e.RiskAfter,
				})
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(items)
			return
		}
	}

	State.mu.RLock()
	defer State.mu.RUnlock()

	history := State.RecoveryHistory
	if history == nil {
		history = make([]RecoveryHistoryItem, 0)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(history)
}

// RollbackRecoveryHandler refuses synthetic in-memory rollbacks. Rollbacks must
// be submitted and approved as explicit recovery actions against the target executor/agent.
func RollbackRecoveryHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	vars := mux.Vars(r)
	actionID := vars["id"]

	store := GetAuthStore()
	if store == nil {
		http.Error(w, `{"error":"Recovery store unavailable"}`, http.StatusInternalServerError)
		return
	}

	exec, err := store.GetRecoveryExecution(r.Context(), actionID)
	if err != nil {
		http.Error(w, `{"error":"Recovery execution record not found"}`, http.StatusNotFound)
		return
	}

	LogAudit(r, "recovery.rollback.blocked", exec.TargetServiceID, exec.RiskLevel, "REJECTED", fmt.Sprintf("action: %s, plan_id: %s", exec.ActionType, exec.ID), "BLOCKED", "synthetic in-memory rollback is disabled; submit an approved recovery action")
	w.WriteHeader(http.StatusNotImplemented)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":  false,
		"actionId": actionID,
		"status":   "unsupported",
		"error":    "synthetic in-memory rollback is disabled; submit and approve an explicit recovery action instead",
	})
}

// Backwards-compatible legacy handler
func RecoveryHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		ExecuteRecoveryHandler(w, r)
		return
	}
	GetRecommendationsHandler(w, r)
}

func GetPendingRecoveryHandler(w http.ResponseWriter, r *http.Request) {
	State.mu.RLock()
	pending := make([]RecoveryAction, 0)
	// Check latest Python recommendations first
	for _, rec := range State.LatestRecommendations {
		if rec.RequiresApproval && !State.ApprovedPlans[rec.ID] {
			rec.Status = "pending_approval"
			pending = append(pending, rec)
		}
	}
	State.mu.RUnlock()
	for _, action := range applicationRecoveryRecommendations(r) {
		if action.RequiresApproval {
			pending = append(pending, action)
		}
	}

	if len(pending) == 0 {
		// If no cached recommendations, evaluate live model
		pred := ComputePredictionOutput()
		State.mu.RLock()
		for _, rec := range pred.RecommendedActions {
			if rec.RequiresApproval && !State.ApprovedPlans[rec.ID] {
				rec.Status = "pending_approval"
				pending = append(pending, rec)
			}
		}
		State.mu.RUnlock()
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(pending)
}

type ApprovalPayload struct {
	ActionID        string            `json:"actionId"`
	TargetServiceID string            `json:"targetServiceId"`
	ActionType      string            `json:"actionType"`
	Parameters      map[string]string `json:"parameters,omitempty"`
	Approver        string            `json:"approver"`
	Reason          string            `json:"reason,omitempty"`
}

func ApproveRecoveryHandler(w http.ResponseWriter, r *http.Request) {
	var payload ApprovalPayload
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, `{"error":"Invalid request payload"}`, http.StatusBadRequest)
		return
	}

	if payload.ActionID == "" {
		http.Error(w, `{"error":"actionId is required"}`, http.StatusBadRequest)
		return
	}
	if payload.TargetServiceID == "" || strings.TrimSpace(payload.ActionType) == "" {
		http.Error(w, `{"error":"targetServiceId and actionType are required for authorization binding"}`, http.StatusBadRequest)
		return
	}
	caller := GetCaller(r)
	if caller == nil || strings.TrimSpace(caller.Email) == "" {
		http.Error(w, `{"error":"Authenticated operator identity is required for approval"}`, http.StatusUnauthorized)
		return
	}
	approver := strings.TrimSpace(caller.Email)
	if supplied := strings.TrimSpace(payload.Approver); supplied != "" && !strings.EqualFold(supplied, "Authorized Operator") && !strings.EqualFold(supplied, approver) {
		http.Error(w, `{"error":"approver must match the authenticated operator"}`, http.StatusForbidden)
		return
	}

	now := time.Now().UTC()
	nowISO := now.Format(time.RFC3339)
	nowTime := now.Format("15:04:05")

	rec := ApprovalRecord{
		ActionID:        payload.ActionID,
		TargetServiceID: payload.TargetServiceID,
		ActionType:      payload.ActionType,
		PayloadDigest:   recoveryPayloadDigest(payload.TargetServiceID, payload.ActionType, payload.Parameters),
		Approver:        approver,
		Timestamp:       nowISO,
		ExpiresAt:       now.Add(5 * time.Minute),
		Reason:          payload.Reason,
	}

	State.mu.Lock()
	if State.ApprovedRecords == nil {
		State.ApprovedRecords = make(map[string]ApprovalRecord)
	}
	State.ApprovedRecords[payload.ActionID] = rec
	State.ApprovedPlans[payload.ActionID] = true

	State.Logs = append(State.Logs, LogEntry{
		ID:          fmt.Sprintf("log-appr-%d", now.UnixNano()),
		Timestamp:   nowTime,
		ServiceID:   payload.TargetServiceID,
		ServiceName: payload.TargetServiceID,
		Level:       "INFO",
		Message:     fmt.Sprintf("RECOVERY AUTHORIZED: Operator [%s] approved action '%s' on %s (ActionID: %s)", approver, payload.ActionType, payload.TargetServiceID, payload.ActionID),
	})
	State.mu.Unlock()
	if store := GetAuthStore(); store != nil {
		if persisted, err := store.GetRecoveryExecution(r.Context(), payload.ActionID); err == nil {
			_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: persisted.ID, Status: "Approved", Approver: approver})
		} else {
			_ = store.CreateRecoveryExecution(r.Context(), &storage.RecoveryExecution{
				ID: payload.ActionID, PlanID: payload.ActionID, ActionID: payload.ActionID,
				ActionType: payload.ActionType, TargetServiceID: payload.TargetServiceID,
				Status: "Approved", RequiresApproval: true, Approver: approver, StartedAt: now,
			})
		}
	}

	LogAudit(r, "recovery.approve", payload.TargetServiceID, "", "APPROVED", fmt.Sprintf("action_id: %s, action_type: %s", payload.ActionID, payload.ActionType), "SUCCESS", "")

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"approved":        true,
		"actionId":        payload.ActionID,
		"targetServiceId": payload.TargetServiceID,
		"actionType":      payload.ActionType,
		"approver":        approver,
		"timestamp":       nowISO,
		"status":          "approval_recorded",
	})
}

func RejectRecoveryHandler(w http.ResponseWriter, r *http.Request) {
	var payload ApprovalPayload
	_ = json.NewDecoder(r.Body).Decode(&payload)

	State.mu.Lock()
	if payload.ActionID != "" {
		delete(State.ApprovedPlans, payload.ActionID)
		delete(State.ApprovedRecords, payload.ActionID)
	}
	State.mu.Unlock()
	if payload.ActionID != "" {
		if store := GetAuthStore(); store != nil {
			_ = store.UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: payload.ActionID, Status: "Rejected"})
		}
	}

	LogAudit(r, "recovery.reject", payload.TargetServiceID, "", "REJECTED", fmt.Sprintf("action_id: %s", payload.ActionID), "SUCCESS", "")

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"rejected": true,
		"actionId": payload.ActionID,
		"status":   "rejected",
	})
}

// ─── Phase 4 Autonomous Recovery Engine ──────────────────────────────────────

// ExecuteAutonomousRecovery autonomously executes a low/medium risk recovery action that does not require human approval
func ExecuteAutonomousRecovery(targetID string, actionType string, actionID string) (*storage.RecoveryExecution, error) {
	if targetID == "" {
		return nil, fmt.Errorf("target service ID is required")
	}

	State.mu.RLock()
	svc, exists := State.Services[targetID]
	State.mu.RUnlock()
	if !exists || svc == nil {
		return nil, fmt.Errorf("service %s not found", targetID)
	}

	store := GetAuthStore()
	if store == nil {
		return nil, fmt.Errorf("recovery registry unavailable")
	}
	registered, err := store.GetService(context.Background(), targetID)
	if err != nil || registered == nil || registered.RecoveryBinding == nil {
		return nil, fmt.Errorf("service has no configured recovery binding")
	}
	plainBinding, decryptErr := storage.DecryptRecoveryBinding(registered.RecoveryBinding)
	if decryptErr != nil {
		return nil, fmt.Errorf("recovery credential could not be decrypted")
	}
	registered.RecoveryBinding = plainBinding
	if strings.ToLower(strings.TrimSpace(registered.MonitoringMode)) != "auto_remediate" {
		return nil, fmt.Errorf("service is not enabled for autonomous recovery")
	}
	executorType := strings.ToLower(strings.TrimSpace(registered.RecoveryBinding.Executor))
	if executorType == "" {
		if strings.EqualFold(strings.TrimSpace(registered.RecoveryBinding.Runtime), "kubernetes") {
			return nil, fmt.Errorf("configured recovery runtime is unsupported; configure a webhook executor")
		}
		executorType = "webhook"
	}
	if executorType == "docker" && os.Getenv("AEGIS_ENABLE_DOCKER_EXECUTOR") != "true" {
		return nil, fmt.Errorf("docker recovery executor is disabled")
	}
	if executorType == "webhook" && strings.TrimSpace(registered.RecoveryBinding.BaseURL) == "" {
		return nil, fmt.Errorf("webhook recovery executor requires base URL")
	}
	allowedAction := false
	for _, allowed := range registered.RecoveryBinding.AllowedActions {
		if strings.EqualFold(NormalizeActionType(allowed), NormalizeActionType(actionType)) {
			allowedAction = true
			break
		}
	}
	if !allowedAction {
		return nil, fmt.Errorf("action is not allowed by the service recovery binding")
	}
	if NormalizeActionType(actionType) != "RESTART" {
		return nil, fmt.Errorf("autonomous executor does not support this action without explicit parameters")
	}
	// 1. Policy check
	assessment := AssessPolicy(actionType, targetID)
	if assessment.RequiresApproval {
		State.mu.Lock()
		State.Logs = append(State.Logs, LogEntry{
			ID:          fmt.Sprintf("log-gate-%d", time.Now().UnixNano()),
			Timestamp:   time.Now().Format("15:04:05"),
			ServiceID:   targetID,
			ServiceName: svc.Name,
			Level:       "WARN",
			Message:     fmt.Sprintf("[APPROVAL GATE] High-risk remediation %s on %s held pending operator authorization (Risk: %s, Score: %.2f)", actionType, svc.Name, assessment.RiskLevel, assessment.RiskScore),
		})
		State.mu.Unlock()
		return nil, fmt.Errorf("action %s on %s requires human operator approval (risk: %s)", actionType, targetID, assessment.RiskLevel)
	}

	// 2. Safety limits check
	if Safety != nil {
		if err := Safety.CanExecute(targetID, assessment.BlastRadiusSize); err != nil {
			return nil, fmt.Errorf("safety limit blocked execution: %w", err)
		}
	}

	// 3. Baseline prediction
	predBefore := ComputePredictionOutput()

	State.mu.Lock()
	now := time.Now()
	planID := fmt.Sprintf("plan-auto-%d", now.UnixNano())
	if actionID == "" {
		actionID = fmt.Sprintf("act-auto-%d", now.UnixNano())
	}

	metricsBefore := map[string]interface{}{
		"cpu":       svc.CPU,
		"memory":    svc.Memory,
		"latency":   svc.Latency,
		"errorRate": svc.ErrorRate,
		"status":    svc.Status,
		"replicas":  svc.Replicas,
	}

	// Register in-flight action with Safety limits manager
	if Safety != nil {
		Safety.RegisterDispatch(planID, targetID, actionType, assessment.BlastRadiusSize)
	}

	// Persist initial execution record in storage
	execRecord := &storage.RecoveryExecution{
		ID:               planID,
		PlanID:           planID,
		ActionID:         actionID,
		ActionType:       actionType,
		TargetServiceID:  targetID,
		Status:           "Dispatching",
		RiskLevel:        assessment.RiskLevel,
		RiskScore:        assessment.RiskScore,
		RequiresApproval: false,
		Approver:         "Autonomous Decision Engine",
		DryRun:           false,
		DurationMs:       0,
		DurationStr:      "0.0s",
		MetricsBefore:    metricsBefore,
		RiskBefore:       predBefore.FailureProbability,
		StartedAt:        now.UTC(),
	}
	if store := GetAuthStore(); store != nil {
		_ = store.CreateRecoveryExecution(context.Background(), execRecord)
	}

	// An action dispatch does not alter observed service metrics or prove recovery.
	if svc.Status != "healthy" {
		svc.Status = "remediating"
	}

	actionTitle := fmt.Sprintf("Autonomous Remediation: %s on %s", actionType, svc.Name)
	svcName := svc.Name

	State.Logs = append(State.Logs, LogEntry{
		ID:          fmt.Sprintf("log-auto-%d", now.UnixNano()),
		Timestamp:   now.Format("15:04:05"),
		ServiceID:   targetID,
		ServiceName: svcName,
		Level:       "INFO",
		Message:     fmt.Sprintf("Autonomous action %s dispatched to configured target for %s (risk: %s, score: %.2f)", actionType, svcName, assessment.RiskLevel, assessment.RiskScore),
	})
	State.mu.Unlock()

	var dispatchErr error
	if executorType == "webhook" {
		plainBinding, decryptErr := storage.DecryptRecoveryBinding(registered.RecoveryBinding)
		if decryptErr != nil {
			dispatchErr = fmt.Errorf("recovery credential could not be decrypted")
		} else {
			_, dispatchErr = recoveryexecutor.NewWebhookExecutor(nil).Execute(context.Background(), recoveryexecutor.Action{
				Type: actionType,
			}, recoveryexecutor.Node{
				ID: targetID, Executor: executorType, BaseURL: plainBinding.BaseURL,
				AuthToken: plainBinding.AuthToken, Replicas: svc.Replicas,
			})
		}
	} else {
		dispatchErr = fmt.Errorf("docker autonomous execution requires an explicit gateway integration")
	}
	if dispatchErr != nil {
		completedAt := time.Now().UTC()
		_ = store.UpdateRecoveryExecution(context.Background(), &storage.RecoveryExecution{ID: planID, Status: "Failed", CompletedAt: &completedAt})
		_ = store.AppendAuditLog(context.Background(), &storage.AuditLogEntry{
			Timestamp: completedAt, ActorID: "system", ActorEmail: "aegis-autonomous-agent@system.internal",
			ActorRole: "system", Action: "recovery.dispatch", TargetServiceID: targetID,
			RiskLevel: assessment.RiskLevel, ApprovalStatus: "AUTONOMOUS", Payload: fmt.Sprintf("action: %s, plan_id: %s", actionType, planID), ResultStatus: "FAILED", ErrorMessage: dispatchErr.Error(),
		})
		if Safety != nil {
			Safety.CompleteDispatch(planID)
		}
		return nil, fmt.Errorf("recovery dispatch failed: %w", dispatchErr)
	}
	_ = store.UpdateRecoveryExecution(context.Background(), &storage.RecoveryExecution{ID: planID, Status: "Verifying"})

	startRecoveryVerification(planID, actionID, targetID, actionType, actionTitle, svcName, predBefore.FailureProbability, svc.Replicas, nil, predBefore.MemoryLeaks)

	// Record audit log
	if store := GetAuthStore(); store != nil {
		_ = store.AppendAuditLog(context.Background(), &storage.AuditLogEntry{
			Timestamp:       now.UTC(),
			ActorID:         "system",
			ActorEmail:      "aegis-autonomous-agent@system.internal",
			ActorRole:       "system",
			Action:          "recovery.autonomous_execute",
			TargetServiceID: targetID,
			RiskLevel:       assessment.RiskLevel,
			ApprovalStatus:  "AUTONOMOUS",
			Payload:         fmt.Sprintf("action: %s, plan_id: %s", actionType, planID),
			ResultStatus:    "DISPATCHED",
		})
	}

	return execRecord, nil
}

func GetAutonomousRecoveryStatusHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	State.mu.RLock()
	enabled := State.AutonomousRecovery
	State.mu.RUnlock()

	activeCount := 0
	cooldown := 30
	maxConcurrent := 2
	if Safety != nil {
		activeCount = Safety.ActiveDispatchCount()
		cooldown = int(Safety.GetServiceCooldown().Seconds())
		maxConcurrent = Safety.GetMaxConcurrent()
	}

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"enabled":          enabled,
		"policy":           "two-tier-risk-approval",
		"autoExecuteLow":   true,
		"cooldownSec":      cooldown,
		"maxConcurrent":    maxConcurrent,
		"activeDispatches": activeCount,
	})
}

func SetAutonomousRecoveryStatusHandler(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	var req struct {
		Enabled bool `json:"enabled"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Invalid request payload"}`, http.StatusBadRequest)
		return
	}

	State.mu.Lock()
	State.AutonomousRecovery = req.Enabled
	State.mu.Unlock()

	LogAudit(r, "recovery.autonomous_toggle", "system", "MEDIUM", "", fmt.Sprintf("autonomousRecovery set to %v", req.Enabled), "SUCCESS", "")

	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"enabled": req.Enabled,
		"message": fmt.Sprintf("Autonomous self-healing mode set to %v", req.Enabled),
	})
}
