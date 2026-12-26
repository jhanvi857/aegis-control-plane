package routes

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
	"github.com/gorilla/mux"
	"gopkg.in/yaml.v3"
)

type appRegistrationRequest struct {
	Name         string                       `json:"name"`
	Services     []storage.ApplicationService `json:"services"`
	TopologyYAML string                       `json:"topology_yaml,omitempty"`
}

var appUniqueSeq atomic.Uint64

func appID(name string) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s-%d-%d", strings.ToLower(strings.TrimSpace(name)), time.Now().UnixNano(), appUniqueSeq.Add(1))))
	return "app-" + hex.EncodeToString(sum[:])[:16]
}

func newAppKey() (string, string, string) {
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	key := "aegis_app_" + hex.EncodeToString(raw)
	sum := sha256.Sum256([]byte(key))
	return key, hex.EncodeToString(sum[:]), key[:16]
}

func normalizeAppService(service storage.ApplicationService) storage.ApplicationService {
	if service.Mode == "" {
		service.Mode = "recommend"
	}
	if service.AllowedActions == nil {
		service.AllowedActions = []string{}
	}
	return service
}

func CreateApplicationHandler(w http.ResponseWriter, r *http.Request) {
	var req appRegistrationRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid application payload"}`, http.StatusBadRequest)
		return
	}
	if len(req.Services) == 0 && strings.TrimSpace(req.TopologyYAML) != "" {
		var topology struct {
			SystemName string `yaml:"system_name"`
			Nodes      []struct {
				ID             string   `yaml:"id"`
				Name           string   `yaml:"name"`
				BaseURL        string   `yaml:"base_url"`
				Host           string   `yaml:"host"`
				Port           int      `yaml:"port"`
				Environment    string   `yaml:"environment"`
				DependsOn      []string `yaml:"depends_on"`
				Dependencies   []string `yaml:"dependencies"`
				HealthURL      string   `yaml:"health_url"`
				HealthEndpoint string   `yaml:"health_endpoint"`
				Region         string   `yaml:"region"`
				Provider       string   `yaml:"provider"`
				Mode           string   `yaml:"mode"`
				Allowed        []string `yaml:"allowed_actions"`
			} `yaml:"nodes"`
			Services []storage.ApplicationService `yaml:"services"`
		}
		if err := yaml.Unmarshal([]byte(req.TopologyYAML), &topology); err != nil {
			http.Error(w, `{"error":"invalid topology_yaml"}`, http.StatusBadRequest)
			return
		}
		if strings.TrimSpace(req.Name) == "" {
			req.Name = topology.SystemName
		}
		req.Services = topology.Services
		if len(req.Services) == 0 {
			for _, node := range topology.Nodes {
				baseURL := strings.TrimSpace(node.BaseURL)
				if baseURL == "" && node.Host != "" {
					baseURL = fmt.Sprintf("http://%s", node.Host)
					if node.Port > 0 {
						baseURL = fmt.Sprintf("%s:%d", baseURL, node.Port)
					}
				}
				if strings.TrimSpace(req.Name) == "" {
					http.Error(w, `{"error":"name is required (or provide system_name in topology_yaml)"}`, http.StatusBadRequest)
					return
				}
				healthURL := strings.TrimSpace(node.HealthURL)
				if healthURL == "" {
					healthURL = strings.TrimSpace(node.HealthEndpoint)
				}
				dependsOn := node.DependsOn
				if len(dependsOn) == 0 {
					dependsOn = node.Dependencies
				}
				mode := node.Mode
				if mode == "" {
					mode = "recommend"
				}
				req.Services = append(req.Services, storage.ApplicationService{
					ID: node.ID, Name: node.Name, BaseURL: baseURL, Host: node.Host,
					Environment: node.Environment, DependsOn: dependsOn, HealthURL: healthURL,
					Region: node.Region, Provider: node.Provider, Mode: mode,
					AllowedActions: node.Allowed,
				})
			}
		}
	}
	if len(req.Services) == 0 {
		http.Error(w, `{"error":"at least one service is required"}`, http.StatusBadRequest)
		return
	}
	seen := map[string]bool{}
	for i := range req.Services {
		req.Services[i] = normalizeAppService(req.Services[i])
		s := &req.Services[i]
		if s.ID == "" || s.Name == "" || seen[s.ID] {
			http.Error(w, `{"error":"each service needs a unique id and name"}`, http.StatusBadRequest)
			return
		}
		if s.Mode != "observe" && s.Mode != "recommend" && s.Mode != "execute" && s.Mode != "auto_low" {
			http.Error(w, `{"error":"invalid service mode"}`, http.StatusBadRequest)
			return
		}
		seen[s.ID] = true
	}
	caller := GetCaller(r)
	createdBy := "system"
	if caller != nil {
		createdBy = caller.ActorID
	}
	app := &storage.Application{ID: appID(req.Name), Name: strings.TrimSpace(req.Name), Services: req.Services, CreatedBy: createdBy, CreatedAt: time.Now().UTC()}
	if err := GetAuthStore().CreateApplication(r.Context(), app); err != nil {
		http.Error(w, `{"error":"failed to create application"}`, http.StatusInternalServerError)
		return
	}
	rawKey, hash, prefix := newAppKey()
	key := &storage.APIKey{ID: "key-" + app.ID, Name: app.Name, KeyPrefix: prefix, KeyHash: hash, Scopes: "agent:poll,agent:result,ingest", Role: storage.RoleOperator, CreatedBy: createdBy, AppID: app.ID}
	if err := GetAuthStore().CreateAPIKey(r.Context(), key); err != nil {
		http.Error(w, `{"error":"failed to create application key"}`, http.StatusInternalServerError)
		return
	}
	LogAudit(r, "application.create", app.ID, "LOW", "", "services="+fmt.Sprint(len(app.Services)), "SUCCESS", "")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{"application": app, "api_key": rawKey, "warning": "Store this key now. It will not be shown again."})
}

func ListApplicationsHandler(w http.ResponseWriter, r *http.Request) {
	caller := GetCaller(r)
	owner := ""
	if caller == nil {
		http.Error(w, `{"error":"authentication required"}`, http.StatusUnauthorized)
		return
	}
	if caller.Role != storage.RoleAdmin {
		owner = caller.ActorID
	}
	apps, err := GetAuthStore().ListApplications(r.Context(), owner)
	if err != nil {
		http.Error(w, `{"error":"failed to list applications"}`, http.StatusInternalServerError)
		return
	}
	_ = json.NewEncoder(w).Encode(apps)
}

func GetApplicationHandler(w http.ResponseWriter, r *http.Request) {
	app, err := GetAuthStore().GetApplication(r.Context(), mux.Vars(r)["id"])
	if err != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	if !applicationOwnedByCaller(app, GetCaller(r)) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}

	_ = json.NewEncoder(w).Encode(app)
}

func UpdateApplicationPermissionsHandler(w http.ResponseWriter, r *http.Request) {
	app, err := GetAuthStore().GetApplication(r.Context(), mux.Vars(r)["id"])
	if err != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	if !applicationOwnedByCaller(app, GetCaller(r)) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	var payload struct {
		Mode           string   `json:"mode"`
		AllowedActions []string `json:"allowed_actions"`
	}
	if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
		http.Error(w, `{"error":"invalid permissions payload"}`, http.StatusBadRequest)
		return
	}
	if payload.Mode != "observe" && payload.Mode != "recommend" && payload.Mode != "execute" && payload.Mode != "auto_low" {
		http.Error(w, `{"error":"invalid mode"}`, http.StatusBadRequest)
		return
	}
	for i := range app.Services {
		if app.Services[i].ID == mux.Vars(r)["service"] {
			app.Services[i].Mode = payload.Mode
			app.Services[i].AllowedActions = payload.AllowedActions
			if err := GetAuthStore().UpdateApplication(r.Context(), app); err != nil {
				http.Error(w, `{"error":"failed to update permissions"}`, http.StatusInternalServerError)
				return
			}
			LogAudit(r, "application.permissions.update", app.Services[i].ID, "LOW", "", payload.Mode, "SUCCESS", "")
			_ = json.NewEncoder(w).Encode(app.Services[i])
			return
		}
	}
	http.Error(w, `{"error":"service not found"}`, http.StatusNotFound)
}

func applicationOwnedByCaller(app *storage.Application, caller *storage.CallerContext) bool {
	if app == nil || caller == nil {
		return false
	}
	return caller.Role == storage.RoleAdmin || (caller.ActorID != "" && app.CreatedBy == caller.ActorID)
}

func riskForAppAction(action string) string {
	switch strings.ToUpper(action) {
	case "FLUSH_CACHE":
		return "LOW"
	case "INCREASE_POOL", "SCALE_UP":
		return "MEDIUM"
	case "RESTART", "REROUTE_TRAFFIC", "ISOLATE":
		return "HIGH"
	default:
		return "HIGH"
	}
}

func actionSignature(action *storage.QueuedAction) string {
	return actionSignatureWithSecret(action, os.Getenv("AEGIS_ACTION_SIGNING_SECRET"))
}

func actionSignatureWithSecret(action *storage.QueuedAction, secret string) string {
	if secret == "" || action == nil {
		return ""
	}
	mac := hmac.New(sha256.New, []byte(secret))
	params := action.Parameters
	if params == nil {
		params = map[string]string{}
	}
	parameters, _ := json.Marshal(params)
	_, _ = mac.Write([]byte(action.ID + "|" + action.AppID + "|" + action.ServiceID + "|" + action.Action + "|" + action.ExpiresAt.UTC().Truncate(time.Microsecond).Format(time.RFC3339Nano) + "|" + string(parameters)))
	return hex.EncodeToString(mac.Sum(nil))
}

// QueueApprovedRecoveryAction routes an already-approved recovery plan into
// the existing app-scoped pull queue. The app registration is the owner-side
// authorization boundary; the agent applies its separate local allowlist.
func QueueApprovedRecoveryAction(ctx context.Context, store storage.Store, queueID, actionID, serviceID, actionType, appIDValue, appServiceID, approver string, parameters map[string]string) (*storage.QueuedAction, error) {
	if store == nil || queueID == "" || actionID == "" {
		return nil, fmt.Errorf("recovery action and store are required")
	}
	apps, err := store.ListApplications(ctx, "")
	if err != nil {
		return nil, fmt.Errorf("load agent applications: %w", err)
	}
	var matchedApp *storage.Application
	var matchedService *storage.ApplicationService
	for _, app := range apps {
		if appIDValue != "" && app.ID != appIDValue {
			continue
		}
		for i := range app.Services {
			service := &app.Services[i]
			if service.ID != appServiceID {
				continue
			}
			if matchedApp != nil {
				return nil, fmt.Errorf("agent service mapping is ambiguous")
			}
			matchedApp, matchedService = app, service
		}
	}
	if matchedApp == nil || matchedService == nil {
		return nil, fmt.Errorf("no application agent is registered for service %q", appServiceID)
	}
	mode := strings.ToLower(strings.TrimSpace(matchedService.Mode))
	if mode != "execute" && mode != "auto_low" {
		return nil, fmt.Errorf("application service %q is not enabled for execution", appServiceID)
	}
	allowed := false
	for _, candidate := range matchedService.AllowedActions {
		if strings.EqualFold(strings.TrimSpace(candidate), strings.TrimSpace(actionType)) || strings.EqualFold(NormalizeActionType(candidate), NormalizeActionType(actionType)) {
			allowed = true
			break
		}
	}
	if !allowed {
		return nil, fmt.Errorf("application service %q does not allow %s", appServiceID, actionType)
	}
	actions, err := store.ListQueuedActions(ctx, matchedApp.ID, nil)
	if err != nil {
		return nil, fmt.Errorf("check existing agent actions: %w", err)
	}
	for _, existing := range actions {
		if existing.ID == queueID {
			if existing.ServiceID == appServiceID && existing.Action == strings.ToUpper(strings.TrimSpace(actionType)) && (existing.State == "APPROVED" || existing.State == "DISPATCHED") {
				return existing, nil
			}
			return nil, fmt.Errorf("recovery action ID already exists in agent queue")
		}
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	queued := &storage.QueuedAction{
		ID: queueID, AppID: matchedApp.ID, ServiceID: appServiceID, Action: strings.ToUpper(strings.TrimSpace(actionType)),
		RiskLevel: riskForAppAction(actionType), State: "APPROVED", ExpiresAt: now.Add(10 * time.Minute), ApprovedBy: approver,
		ApprovedAt: &now, SignedToken: "", Parameters: parameters, CreatedAt: now,
	}
	queued.SignedToken = actionSignature(queued)
	if queued.SignedToken == "" {
		return nil, fmt.Errorf("action signing is not configured")
	}
	if err := store.CreateQueuedAction(ctx, queued); err != nil {
		return nil, fmt.Errorf("queue approved recovery action: %w", err)
	}
	return queued, nil
}

type proposeActionRequest struct {
	ServiceID      string                 `json:"service_id"`
	Action         string                 `json:"action"`
	Evidence       map[string]interface{} `json:"evidence"`
	ExpectedEffect string                 `json:"expected_effect"`
	Parameters     map[string]string      `json:"parameters"`
	TTLSeconds     int                    `json:"ttl_seconds"`
}

func ProposeApplicationActionHandler(w http.ResponseWriter, r *http.Request) {
	appIDValue := mux.Vars(r)["id"]
	app, err := GetAuthStore().GetApplication(r.Context(), appIDValue)
	if err != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	caller := GetCaller(r)
	if !applicationOwnedByCaller(app, caller) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	var req proposeActionRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid action payload"}`, http.StatusBadRequest)
		return
	}
	var service *storage.ApplicationService
	for i := range app.Services {
		if app.Services[i].ID == req.ServiceID {
			service = &app.Services[i]
			break
		}
	}
	if service == nil {
		http.Error(w, `{"error":"unknown service_id"}`, http.StatusBadRequest)
		return
	}
	action := strings.ToUpper(strings.TrimSpace(req.Action))
	allowed := false
	for _, candidate := range service.AllowedActions {
		if strings.EqualFold(candidate, action) {
			allowed = true
		}
	}
	if !allowed {
		http.Error(w, `{"error":"action is not allowed for this service"}`, http.StatusForbidden)
		LogAudit(r, "application.action.blocked", req.ServiceID, riskForAppAction(action), "", action, "BLOCKED", "action not allowed")
		return
	}
	ttl := time.Duration(req.TTLSeconds) * time.Second
	if ttl <= 0 || ttl > time.Hour {
		ttl = 10 * time.Minute
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	queued := &storage.QueuedAction{ID: fmt.Sprintf("act-%d-%d", time.Now().UnixNano(), appUniqueSeq.Add(1)), AppID: appIDValue, ServiceID: req.ServiceID, Action: action, RiskLevel: riskForAppAction(action), Evidence: req.Evidence, ExpectedEffect: req.ExpectedEffect, State: "PROPOSED", ExpiresAt: now.Add(ttl), Parameters: req.Parameters, CreatedAt: now, ProposedBy: caller.ActorID}
	queued.ETASeconds = 30
	if service.Mode == "auto_low" && queued.RiskLevel == "LOW" {
		queued.State = "APPROVED"
	}
	queued.SignedToken = actionSignature(queued)
	if queued.SignedToken == "" {
		http.Error(w, `{"error":"action signing is not configured"}`, http.StatusServiceUnavailable)
		return
	}
	if err := GetAuthStore().CreateQueuedAction(r.Context(), queued); err != nil {
		http.Error(w, `{"error":"failed to queue action"}`, http.StatusInternalServerError)
		return
	}
	_ = json.NewEncoder(w).Encode(queued)
}

func ApproveApplicationActionHandler(w http.ResponseWriter, r *http.Request) {
	id := mux.Vars(r)["action"]
	actions, err := GetAuthStore().ListQueuedActions(r.Context(), mux.Vars(r)["id"], []string{"PROPOSED"})
	if err != nil {
		http.Error(w, `{"error":"failed to load action"}`, http.StatusInternalServerError)
		return
	}
	var found *storage.QueuedAction
	for _, action := range actions {
		if action.ID == id {
			found = action
			break
		}
	}
	if found == nil {
		http.Error(w, `{"error":"action is expired or not proposed"}`, http.StatusNotFound)
		return
	}
	app, appErr := GetAuthStore().GetApplication(r.Context(), mux.Vars(r)["id"])
	if appErr != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	caller := GetCaller(r)
	if !applicationOwnedByCaller(app, caller) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	if caller == nil || found.ProposedBy == "" || found.ProposedBy == caller.ActorID {
		http.Error(w, `{"error":"a different authenticated operator must approve this action"}`, http.StatusForbidden)
		return
	}
	for _, service := range app.Services {
		if service.ID == found.ServiceID && (service.Mode == "observe" || service.Mode == "recommend") {
			LogAudit(r, "application.action.blocked", found.ServiceID, found.RiskLevel, "REJECTED", found.Action, "BLOCKED", "service mode does not permit execution")
			http.Error(w, `{"error":"service mode does not permit execution"}`, http.StatusForbidden)
			return
		}
	}
	if caller == nil {
		http.Error(w, `{"error":"approval identity required"}`, http.StatusForbidden)
		return
	}
	now := time.Now().UTC()
	found.State = "APPROVED"
	found.ApprovedBy = caller.Email
	found.ApprovedAt = &now
	if err := GetAuthStore().UpdateQueuedActionIfState(r.Context(), found.ID, []string{"PROPOSED"}, "", "", found); err != nil {
		if err == storage.ErrConflict {
			http.Error(w, `{"error":"action state changed concurrently"}`, http.StatusConflict)
			return
		}
		http.Error(w, `{"error":"failed to approve action"}`, http.StatusInternalServerError)
		return
	}
	LogAudit(r, "application.action.approve", found.ServiceID, found.RiskLevel, "APPROVED", found.Action, "SUCCESS", "")
	_ = json.NewEncoder(w).Encode(found)
}

func CreateApplicationAgentHandler(w http.ResponseWriter, r *http.Request) {
	appIDValue := mux.Vars(r)["id"]
	app, err := GetAuthStore().GetApplication(r.Context(), appIDValue)
	if err != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	caller := GetCaller(r)
	if !applicationOwnedByCaller(app, caller) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	var req struct {
		AgentID string `json:"agent_id"`
		Name    string `json:"name"`
	}
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&req)
	}
	agentID := strings.TrimSpace(req.AgentID)
	if agentID == "" {
		var buf [8]byte
		_, _ = rand.Read(buf[:])
		agentID = "agent-" + hex.EncodeToString(buf[:])
	}
	var secretBuf [32]byte
	if _, err := rand.Read(secretBuf[:]); err != nil {
		http.Error(w, `{"error":"failed to generate signing key"}`, http.StatusInternalServerError)
		return
	}
	signingSecret := hex.EncodeToString(secretBuf[:])
	rawKey, hash, prefix := newAppKey()
	createdBy := "system"
	if caller != nil {
		createdBy = caller.ActorID
	}
	keyName := strings.TrimSpace(req.Name)
	if keyName == "" {
		keyName = app.Name + " (" + agentID + ")"
	}
	key := &storage.APIKey{
		ID:            fmt.Sprintf("key-%s-%d", agentID, appUniqueSeq.Add(1)),
		Name:          keyName,
		KeyPrefix:     prefix,
		KeyHash:       hash,
		Scopes:        "agent:poll,agent:result,ingest",
		Role:          storage.RoleOperator,
		CreatedBy:     createdBy,
		AppID:         app.ID,
		AgentID:       agentID,
		SigningSecret: signingSecret,
	}
	if err := GetAuthStore().CreateAPIKey(r.Context(), key); err != nil {
		http.Error(w, `{"error":"failed to create per-agent credential"}`, http.StatusInternalServerError)
		return
	}
	LogAudit(r, "application.agent.create", app.ID, "LOW", "", "agent_id="+agentID, "SUCCESS", "")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"app_id":         app.ID,
		"agent_id":       agentID,
		"key_id":         key.ID,
		"api_key":        rawKey,
		"signing_secret": signingSecret,
		"warning":        "Store this API key and signing secret now. They will not be shown again.",
	})
}

func ResolveApplicationActionHandler(w http.ResponseWriter, r *http.Request) {
	appIDValue := mux.Vars(r)["id"]
	actionID := mux.Vars(r)["action"]
	app, err := GetAuthStore().GetApplication(r.Context(), appIDValue)
	if err != nil {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	caller := GetCaller(r)
	if !applicationOwnedByCaller(app, caller) {
		http.Error(w, `{"error":"application not found"}`, http.StatusNotFound)
		return
	}
	var req struct {
		Status string `json:"status"`
		Reason string `json:"reason"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"invalid resolve payload"}`, http.StatusBadRequest)
		return
	}
	status := strings.ToUpper(strings.TrimSpace(req.Status))
	if status != "SUCCEEDED" && status != "FAILED" {
		http.Error(w, `{"error":"status must be SUCCEEDED or FAILED"}`, http.StatusBadRequest)
		return
	}
	action, err := GetAuthStore().GetQueuedAction(r.Context(), actionID)
	if err != nil || action == nil || action.AppID != appIDValue {
		http.Error(w, `{"error":"action not found"}`, http.StatusNotFound)
		return
	}
	if action.State != "UNKNOWN" {
		http.Error(w, `{"error":"only UNKNOWN actions can be resolved by an operator"}`, http.StatusConflict)
		return
	}
	resolvedNote := strings.TrimSpace(req.Reason)
	if resolvedNote == "" {
		resolvedNote = "operator resolved UNKNOWN"
	}
	combinedLogs := strings.TrimSpace(action.ResultLogs)
	if combinedLogs != "" {
		combinedLogs += "\n"
	}
	combinedLogs += fmt.Sprintf("[operator:%s] resolved UNKNOWN -> %s: %s", caller.Email, status, resolvedNote)
	next := &storage.QueuedAction{
		State:      status,
		ResultLogs: combinedLogs,
	}
	if err := GetAuthStore().UpdateQueuedActionIfState(r.Context(), action.ID, []string{"UNKNOWN"}, "", "", next); err != nil {
		if err == storage.ErrConflict {
			http.Error(w, `{"error":"action is no longer in UNKNOWN state"}`, http.StatusConflict)
			return
		}
		http.Error(w, `{"error":"failed to resolve action"}`, http.StatusInternalServerError)
		return
	}
	if exec, execErr := GetAuthStore().GetRecoveryExecution(r.Context(), action.ID); execErr == nil && exec != nil {
		execStatus := "AgentFailed"
		if status == "SUCCEEDED" {
			execStatus = "AgentSucceeded"
		}
		now := time.Now().UTC()
		_ = GetAuthStore().UpdateRecoveryExecution(r.Context(), &storage.RecoveryExecution{
			ID:           exec.ID,
			Status:       execStatus,
			ErrorMessage: resolvedNote,
			CompletedAt:  &now,
		})
	}
	LogAudit(r, "application.action.resolve", action.ServiceID, action.RiskLevel, status, fmt.Sprintf("action_id=%s reason=%s", action.ID, resolvedNote), "SUCCESS", "")
	updated, _ := GetAuthStore().GetQueuedAction(r.Context(), action.ID)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(updated)
}

var ingestLimiter = struct {
	sync.Mutex
	counts map[string][]time.Time
}{counts: map[string][]time.Time{}}

func allowIngest(key string) bool {
	ingestLimiter.Lock()
	defer ingestLimiter.Unlock()
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	recent := ingestLimiter.counts[key][:0]
	for _, stamp := range ingestLimiter.counts[key] {
		if stamp.After(cutoff) {
			recent = append(recent, stamp)
		}
	}
	if len(recent) >= 120 {
		ingestLimiter.counts[key] = recent
		return false
	}
	ingestLimiter.counts[key] = append(recent, now)
	return true
}
