package routes

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strings"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

func appKeyCaller(r *http.Request, scope string) (*storage.CallerContext, error) {
	caller := GetCaller(r)
	if caller == nil || !caller.IsAPIKey || caller.APIKeyObj == nil || caller.APIKeyObj.AppID == "" || !caller.APIKeyObj.HasScope(scope) {
		return nil, storage.ErrNotFound
	}
	return caller, nil
}

func validateAgentBinding(r *http.Request, caller *storage.CallerContext) error {
	if caller == nil || caller.APIKeyObj == nil {
		return errors.New("missing agent credential")
	}
	boundAgent := strings.TrimSpace(caller.APIKeyObj.AgentID)
	headerAgent := strings.TrimSpace(r.Header.Get("X-Agent-ID"))
	if boundAgent != "" && headerAgent != "" && boundAgent != headerAgent {
		return errors.New("API key is bound to a different agent_id")
	}
	return nil
}

func agentIdentityKey(r *http.Request, caller *storage.CallerContext) string {
	keyID := ""
	boundAgent := ""
	if caller != nil && caller.APIKeyObj != nil {
		keyID = strings.TrimSpace(caller.APIKeyObj.ID)
		boundAgent = strings.TrimSpace(caller.APIKeyObj.AgentID)
	}
	agentID := boundAgent
	if agentID == "" {
		agentID = strings.TrimSpace(r.Header.Get("X-Agent-ID"))
	}
	switch {
	case keyID != "" && agentID != "":
		return keyID + ":" + agentID
	case agentID != "":
		return agentID
	case keyID != "":
		return keyID
	case caller != nil && strings.TrimSpace(caller.Email) != "":
		return strings.TrimSpace(caller.Email)
	default:
		return "default-agent"
	}
}

func agentLeaseDuration() time.Duration {
	leaseSec := getEnvInt("AEGIS_AGENT_LEASE_SEC", 180)
	if leaseSec <= 0 {
		leaseSec = 180
	}
	return time.Duration(leaseSec) * time.Second
}

func AgentPollHandler(w http.ResponseWriter, r *http.Request) {
	caller, err := appKeyCaller(r, "agent:poll")
	if err != nil {
		http.Error(w, `{"error":"application API key required"}`, http.StatusUnauthorized)
		return
	}
	if err := validateAgentBinding(r, caller); err != nil {
		http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusForbidden)
		return
	}
	agentKey := agentIdentityKey(r, caller)
	actions, err := GetAuthStore().ClaimQueuedActions(r.Context(), caller.APIKeyObj.AppID, agentKey, agentLeaseDuration())
	if err != nil {
		http.Error(w, `{"error":"failed to poll actions"}`, http.StatusInternalServerError)
		return
	}
	if caller.APIKeyObj.SigningSecret != "" {
		for i := range actions {
			if actions[i] == nil {
				continue
			}
			sig := actionSignatureWithSecret(actions[i], caller.APIKeyObj.SigningSecret)
			if sig != "" {
				actions[i].SignedToken = sig
				if err := GetAuthStore().UpdateQueuedActionIfState(
					r.Context(),
					actions[i].ID,
					[]string{"DISPATCHED"},
					agentKey,
					actions[i].ClaimToken,
					&storage.QueuedAction{SignedToken: sig},
				); err != nil {
					log.Printf("[agent] failed to persist per-agent signature for action %s: %v", actions[i].ID, err)
					http.Error(w, `{"error":"failed to bind action signature to agent"}`, http.StatusInternalServerError)
					return
				}
			}
		}
	}
	_ = json.NewEncoder(w).Encode(actions)
}

type agentHeartbeatRequest struct {
	ActionID   string `json:"action_id"`
	ClaimToken string `json:"claim_token"`
}

func AgentHeartbeatHandler(w http.ResponseWriter, r *http.Request) {
	caller, err := appKeyCaller(r, "agent:poll")
	if err != nil {
		http.Error(w, `{"error":"application API key required"}`, http.StatusUnauthorized)
		return
	}
	if err := validateAgentBinding(r, caller); err != nil {
		http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusForbidden)
		return
	}
	var req agentHeartbeatRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.ActionID) == "" || strings.TrimSpace(req.ClaimToken) == "" {
		http.Error(w, `{"error":"action_id and claim_token are required"}`, http.StatusBadRequest)
		return
	}
	agentKey := agentIdentityKey(r, caller)
	updated, err := GetAuthStore().RenewQueuedActionLease(r.Context(), req.ActionID, agentKey, req.ClaimToken, agentLeaseDuration())
	if err != nil {
		if errors.Is(err, storage.ErrNotFound) {
			http.Error(w, `{"error":"unknown action"}`, http.StatusNotFound)
			return
		}
		if errors.Is(err, storage.ErrConflict) {
			http.Error(w, `{"error":"heartbeat does not match active claim or lease expired"}`, http.StatusConflict)
			return
		}
		http.Error(w, `{"error":"failed to renew lease"}`, http.StatusInternalServerError)
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"renewed":          true,
		"action_id":        updated.ID,
		"lease_expires_at": updated.LeaseExpiresAt,
	})
}

type agentResult struct {
	ActionID    string `json:"action_id"`
	Status      string `json:"status"`
	Logs        string `json:"logs"`
	SignedToken string `json:"signed_token"`
	ClaimToken  string `json:"claim_token"`
}

func AgentResultHandler(w http.ResponseWriter, r *http.Request) {
	caller, err := appKeyCaller(r, "agent:result")
	if err != nil {
		http.Error(w, `{"error":"application API key required"}`, http.StatusUnauthorized)
		return
	}
	if err := validateAgentBinding(r, caller); err != nil {
		http.Error(w, `{"error":"`+err.Error()+`"}`, http.StatusForbidden)
		return
	}
	var result agentResult
	if err := json.NewDecoder(r.Body).Decode(&result); err != nil {
		http.Error(w, `{"error":"invalid result payload"}`, http.StatusBadRequest)
		return
	}
	action, err := GetAuthStore().GetQueuedAction(r.Context(), result.ActionID)
	if err != nil || action == nil || action.AppID != caller.APIKeyObj.AppID || action.ExpiresAt.Before(time.Now()) {
		http.Error(w, `{"error":"unknown or expired action"}`, http.StatusNotFound)
		return
	}
	if result.SignedToken == "" || result.SignedToken != action.SignedToken {
		http.Error(w, `{"error":"invalid action signature"}`, http.StatusForbidden)
		return
	}
	agentKey := agentIdentityKey(r, caller)
	if result.ClaimToken == "" || result.ClaimToken != action.ClaimToken || action.ClaimedBy != agentKey {
		http.Error(w, `{"error":"result does not match the active agent claim"}`, http.StatusForbidden)
		return
	}
	status := strings.ToUpper(strings.TrimSpace(result.Status))
	if status != "SUCCEEDED" && status != "FAILED" && status != "UNKNOWN" {
		http.Error(w, `{"error":"status must be SUCCEEDED, FAILED, or UNKNOWN"}`, http.StatusBadRequest)
		return
	}
	if action.State == "SUCCEEDED" || action.State == "FAILED" || action.State == "UNKNOWN" {
		if action.State == status {
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"accepted": true, "idempotent": true, "state": action.State})
			return
		}
		http.Error(w, `{"error":"action already finalized with different status"}`, http.StatusConflict)
		return
	}
	if action.State != "DISPATCHED" {
		http.Error(w, `{"error":"action has not been dispatched"}`, http.StatusConflict)
		return
	}
	if action.LeaseExpiresAt == nil || !action.LeaseExpiresAt.After(time.Now()) {
		http.Error(w, `{"error":"agent claim lease has expired"}`, http.StatusConflict)
		return
	}
	err = GetAuthStore().UpdateQueuedActionIfState(
		r.Context(),
		action.ID,
		[]string{"DISPATCHED"},
		agentKey,
		result.ClaimToken,
		&storage.QueuedAction{State: status, ResultLogs: result.Logs},
	)
	if err != nil {
		if errors.Is(err, storage.ErrConflict) {
			http.Error(w, `{"error":"action state changed concurrently"}`, http.StatusConflict)
			return
		}
		http.Error(w, `{"error":"failed to record result"}`, http.StatusInternalServerError)
		return
	}
	if executions, listErr := GetAuthStore().ListRecoveryExecutions(r.Context(), 500); listErr == nil {
		executionStatus := "AgentFailed"
		switch status {
		case "SUCCEEDED":
			executionStatus = "AgentSucceeded"
		case "UNKNOWN":
			executionStatus = "Unknown"
		}
		completedAt := time.Now().UTC()
		for _, execution := range executions {
			if execution == nil || execution.ID != action.ID || execution.Status != "Queued" {
				continue
			}
			_ = GetAuthStore().UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{ID: execution.ID, Status: executionStatus, CompletedAt: &completedAt})
			if status == "SUCCEEDED" {
				targetNode := execution.TargetServiceID
				if targetNode == "" {
					targetNode = action.ServiceID
				}
				svcName := targetNode
				replicasBefore := 1
				State.mu.RLock()
				if svc := State.Services[targetNode]; svc != nil {
					if svc.Name != "" {
						svcName = svc.Name
					}
					if svc.Replicas > 0 {
						replicasBefore = svc.Replicas
					}
				}
				State.mu.RUnlock()
				predBefore := ComputePredictionOutput()
				startRecoveryVerification(execution.ID, action.ID, targetNode, action.Action, action.Action+" on "+svcName, svcName, predBefore.FailureProbability, replicasBefore, action.Parameters, predBefore.MemoryLeaks)
			}
		}
	}
	actor := caller.Email
	LogAudit(r, "agent.action.result", action.ServiceID, action.RiskLevel, action.ApprovedBy, "action="+action.Action, status, "reported_by="+actor)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"accepted": true, "state": status})
}
