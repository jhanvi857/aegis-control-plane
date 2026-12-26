package recoveryagent

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Action struct {
	ID             string            `json:"id"`
	AppID          string            `json:"app_id"`
	ServiceID      string            `json:"service_id"`
	Action         string            `json:"action"`
	State          string            `json:"state"`
	ExpiresAt      time.Time         `json:"expires_at"`
	LeaseExpiresAt *time.Time        `json:"lease_expires_at,omitempty"`
	ClaimToken     string            `json:"claim_token"`
	SignedToken    string            `json:"signed_token"`
	Parameters     map[string]string `json:"parameters,omitempty"`
}

type Target struct {
	Executor             string   `json:"executor,omitempty"`
	SystemdUnit          string   `json:"systemd_unit,omitempty"`
	Container            string   `json:"container,omitempty"`
	ComposeFile          string   `json:"compose_file,omitempty"`
	ComposeFiles         []string `json:"compose_files,omitempty"`
	ComposeProject       string   `json:"compose_project,omitempty"`
	ComposeProfiles      []string `json:"compose_profiles,omitempty"`
	ComposeService       string   `json:"compose_service,omitempty"`
	K8sNamespace         string   `json:"k8s_namespace,omitempty"`
	K8sKind              string   `json:"k8s_kind,omitempty"`
	K8sName              string   `json:"k8s_name,omitempty"`
	Kubeconfig           string   `json:"kubeconfig,omitempty"`
	AWSRegion            string   `json:"aws_region,omitempty"`
	ECSCluster           string   `json:"ecs_cluster,omitempty"`
	ECSService           string   `json:"ecs_service,omitempty"`
	EC2InstanceID        string   `json:"ec2_instance_id,omitempty"`
	AutoScalingGroup     string   `json:"autoscaling_group,omitempty"`
	RenderServiceID      string   `json:"render_service_id,omitempty"`
	RenderServiceType    string   `json:"render_service_type,omitempty"`
	RenderAPIBase        string   `json:"render_api_base,omitempty"`
	RailwayServiceID     string   `json:"railway_service_id,omitempty"`
	RailwayEnvironmentID string   `json:"railway_environment_id,omitempty"`
	RailwayDeploymentID  string   `json:"railway_deployment_id,omitempty"`
	RailwayAPIBase       string   `json:"railway_api_base,omitempty"`
	AllowedActions       []string `json:"allowed_actions"`
	MinReplicas          int      `json:"min_replicas,omitempty"`
	MaxReplicas          int      `json:"max_replicas,omitempty"`
}

type Config struct {
	AgentID           string            `json:"agent_id,omitempty"`
	GatewayURL        string            `json:"gateway_url"`
	APIKey            string            `json:"api_key,omitempty"`
	AppID             string            `json:"app_id"`
	SigningSecret     string            `json:"signing_secret,omitempty"`
	PollInterval      string            `json:"poll_interval,omitempty"`
	ActionTimeout     string            `json:"action_timeout,omitempty"`
	HeartbeatInterval string            `json:"heartbeat_interval,omitempty"`
	StateFile         string            `json:"state_file"`
	TLSCAFile         string            `json:"tls_ca_file,omitempty"`
	TLSCertFile       string            `json:"tls_cert_file,omitempty"`
	TLSKeyFile        string            `json:"tls_key_file,omitempty"`
	TLSServerName     string            `json:"tls_server_name,omitempty"`
	AllowInsecureHTTP bool              `json:"allow_insecure_http,omitempty"`
	Targets           map[string]Target `json:"targets"`
}

type CommandRunner interface {
	Run(context.Context, string, ...string) (string, error)
}

type resultPayload struct {
	ActionID    string `json:"action_id"`
	Status      string `json:"status"`
	Logs        string `json:"logs"`
	SignedToken string `json:"signed_token"`
	ClaimToken  string `json:"claim_token"`
}

type storedResult struct {
	Status   string `json:"status,omitempty"`
	Logs     string `json:"logs,omitempty"`
	Reported bool   `json:"reported,omitempty"`
	Started  bool   `json:"started,omitempty"`
}

type stateFile struct {
	AgentID string                  `json:"agent_id,omitempty"`
	Actions map[string]storedResult `json:"actions"`
}

type Agent struct {
	Config    Config
	Client    *http.Client
	Runner    CommandRunner
	Executors map[string]Executor
	mu        sync.Mutex
	state     stateFile
}

func New(config Config, client *http.Client, runner CommandRunner) (*Agent, error) {
	if strings.TrimSpace(config.GatewayURL) == "" || strings.TrimSpace(config.APIKey) == "" || strings.TrimSpace(config.AppID) == "" || strings.TrimSpace(config.SigningSecret) == "" || strings.TrimSpace(config.StateFile) == "" {
		return nil, errors.New("gateway_url, api_key, app_id, signing_secret, and state_file are required")
	}
	if len(config.Targets) == 0 {
		return nil, errors.New("at least one local target is required")
	}
	for serviceID, target := range config.Targets {
		if strings.TrimSpace(serviceID) == "" || len(target.AllowedActions) == 0 {
			return nil, errors.New("each local target needs an ID and at least one allowed action")
		}
		for _, action := range target.AllowedActions {
			normalized := strings.ToUpper(strings.TrimSpace(action))
			if normalized == "SCALE" || normalized == "SCALE_UP" {
				if target.MinReplicas < 1 || target.MaxReplicas < target.MinReplicas {
					return nil, fmt.Errorf("target %q requires explicit valid min_replicas and max_replicas", serviceID)
				}
			}
		}
	}
	if configured := strings.TrimSpace(config.ActionTimeout); configured != "" {
		parsed, err := time.ParseDuration(configured)
		if err != nil || parsed <= 0 {
			return nil, fmt.Errorf("invalid action_timeout %q", configured)
		}
	}
	config.GatewayURL = strings.TrimRight(config.GatewayURL, "/")
	if parsedURL, err := url.Parse(config.GatewayURL); err != nil || parsedURL.Scheme == "" || parsedURL.Host == "" {
		return nil, fmt.Errorf("invalid gateway_url %q", config.GatewayURL)
	} else if strings.EqualFold(parsedURL.Scheme, "http") {
		host := parsedURL.Hostname()
		isLoopback := strings.EqualFold(host, "localhost")
		if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
			isLoopback = true
		}
		if !isLoopback && !config.AllowInsecureHTTP && os.Getenv("AEGIS_ALLOW_INSECURE_AGENT_HTTP") != "true" {
			return nil, errors.New("remote gateway_url must use https:// (TLS) unless allow_insecure_http is explicitly enabled")
		}
	}
	if client == nil {
		tlsCfg := &tls.Config{MinVersion: tls.VersionTLS12}
		if strings.TrimSpace(config.TLSServerName) != "" {
			tlsCfg.ServerName = strings.TrimSpace(config.TLSServerName)
		}
		if caPath := strings.TrimSpace(config.TLSCAFile); caPath != "" {
			caPEM, err := os.ReadFile(caPath)
			if err != nil {
				return nil, fmt.Errorf("read tls_ca_file: %w", err)
			}
			pool := x509.NewCertPool()
			if !pool.AppendCertsFromPEM(caPEM) {
				return nil, errors.New("tls_ca_file contains no valid PEM certificates")
			}
			tlsCfg.RootCAs = pool
		}
		if certPath, keyPath := strings.TrimSpace(config.TLSCertFile), strings.TrimSpace(config.TLSKeyFile); certPath != "" || keyPath != "" {
			if certPath == "" || keyPath == "" {
				return nil, errors.New("both tls_cert_file and tls_key_file are required for mTLS")
			}
			cert, err := tls.LoadX509KeyPair(certPath, keyPath)
			if err != nil {
				return nil, fmt.Errorf("load agent client certificate: %w", err)
			}
			tlsCfg.Certificates = []tls.Certificate{cert}
		}
		transport := http.DefaultTransport.(*http.Transport).Clone()
		transport.TLSClientConfig = tlsCfg
		client = &http.Client{Timeout: 15 * time.Second, Transport: transport}
	}
	if runner == nil {
		runner = OSCommandRunner{}
	}
	agent := &Agent{Config: config, Client: client, Runner: runner, Executors: defaultExecutors(), state: stateFile{Actions: map[string]storedResult{}}}
	if err := agent.loadState(); err != nil {
		return nil, err
	}
	if strings.TrimSpace(agent.Config.AgentID) != "" {
		agent.state.AgentID = strings.TrimSpace(agent.Config.AgentID)
	} else if strings.TrimSpace(agent.state.AgentID) == "" {
		var buf [8]byte
		_, _ = rand.Read(buf[:])
		agent.state.AgentID = "agent-" + hex.EncodeToString(buf[:])
		agent.Config.AgentID = agent.state.AgentID
		if err := agent.saveState(); err != nil {
			return nil, err
		}
	} else {
		agent.Config.AgentID = agent.state.AgentID
	}
	return agent, nil
}

func LoadConfig(path string) (Config, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return Config{}, err
	}
	var config Config
	if err := json.Unmarshal(data, &config); err != nil {
		return Config{}, err
	}
	if config.GatewayURL == "" {
		config.GatewayURL = os.Getenv("AEGIS_GATEWAY_URL")
	}
	if config.APIKey == "" {
		config.APIKey = os.Getenv("AEGIS_AGENT_API_KEY")
	}
	if config.AppID == "" {
		config.AppID = os.Getenv("AEGIS_AGENT_APP_ID")
	}
	if config.SigningSecret == "" {
		config.SigningSecret = os.Getenv("AEGIS_ACTION_SIGNING_SECRET")
	}
	if config.TLSCAFile == "" {
		config.TLSCAFile = os.Getenv("AEGIS_AGENT_CA_FILE")
	}
	if config.TLSCertFile == "" {
		config.TLSCertFile = os.Getenv("AEGIS_AGENT_CERT_FILE")
	}
	if config.TLSKeyFile == "" {
		config.TLSKeyFile = os.Getenv("AEGIS_AGENT_KEY_FILE")
	}
	return config, nil
}

func (a *Agent) Run(ctx context.Context) error {
	interval := 3 * time.Second
	if configured := strings.TrimSpace(a.Config.PollInterval); configured != "" {
		parsed, err := time.ParseDuration(configured)
		if err != nil || parsed <= 0 {
			return fmt.Errorf("invalid poll_interval %q", configured)
		}
		interval = parsed
	}
	for {
		if err := a.PollOnce(ctx); err != nil && ctx.Err() == nil {
			fmt.Fprintf(os.Stderr, "agent poll: %v\n", err)
		}
		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
	}
}

func (a *Agent) PollOnce(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.Config.GatewayURL+"/agent/poll", nil)
	if err != nil {
		return err
	}
	req.Header.Set("X-API-Key", a.Config.APIKey)
	req.Header.Set("X-Agent-ID", a.Config.AgentID)
	resp, err := a.Client.Do(req)
	if err != nil {
		return err
	}
	body, readErr := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	_ = resp.Body.Close()
	if readErr != nil {
		return readErr
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("poll returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	var actions []Action
	if err := json.Unmarshal(body, &actions); err != nil {
		return fmt.Errorf("decode actions: %w", err)
	}
	var errs []string
	for _, action := range actions {
		if strings.EqualFold(action.State, "DISPATCHED") {
			if err := a.processAction(ctx, action); err != nil {
				errs = append(errs, action.ID+": "+err.Error())
			}
		}
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

func (a *Agent) processAction(ctx context.Context, action Action) error {
	if action.ID == "" || !action.ExpiresAt.After(time.Now()) || action.LeaseExpiresAt == nil || !action.LeaseExpiresAt.After(time.Now()) || action.ClaimToken == "" {
		return errors.New("action is missing an ID or has expired")
	}
	if !VerifySignature(action, a.Config.SigningSecret) {
		return errors.New("action signature is invalid")
	}
	if action.AppID != a.Config.AppID {
		return errors.New("action is for a different application")
	}
	a.mu.Lock()
	prior, exists := a.state.Actions[action.ID]
	if !exists {
		prior.Started = true
		a.state.Actions[action.ID] = prior
		if err := a.saveState(); err != nil {
			a.mu.Unlock()
			return fmt.Errorf("persist action claim: %w", err)
		}
	}
	a.mu.Unlock()
	if exists {
		if prior.Started && prior.Status == "" {
			prior.Status = "UNKNOWN"
			prior.Logs = "agent restarted mid-action; execution outcome unknown, reconciliation required"
			a.mu.Lock()
			a.state.Actions[action.ID] = prior
			saveErr := a.saveState()
			a.mu.Unlock()
			if saveErr != nil {
				return fmt.Errorf("persist unknown crash state: %w", saveErr)
			}
			return a.reportResult(ctx, action, prior)
		}
		if prior.Status != "" && !prior.Reported {
			return a.reportResult(ctx, action, prior)
		}
		return nil
	}

	result := storedResult{Status: "FAILED"}
	target, allowed := a.Config.Targets[action.ServiceID]
	if !allowed || !containsAction(target.AllowedActions, action.Action) {
		result.Logs = "local allowlist rejected service/action"
	} else {
		execName := resolveExecutorName(target)
		exec, ok := a.Executors[execName]
		if !ok {
			result.Logs = fmt.Sprintf("unsupported executor %q", execName)
		} else {
			execTimeout := 60 * time.Second
			if configured := strings.TrimSpace(a.Config.ActionTimeout); configured != "" {
				if parsed, err := time.ParseDuration(configured); err == nil && parsed > 0 {
					execTimeout = parsed
				}
			}
			execCtx, cancel := context.WithTimeout(ctx, execTimeout)
			hbDone := a.startHeartbeat(execCtx, action)
			output, runErr := exec.Execute(execCtx, a.Runner, target, action)
			cancel()
			<-hbDone
			if runErr != nil {
				result.Logs = output + errorString(runErr)
			} else {
				result.Status = "SUCCEEDED"
				result.Logs = output
			}
		}
	}
	a.mu.Lock()
	a.state.Actions[action.ID] = result
	saveErr := a.saveState()
	a.mu.Unlock()
	if saveErr != nil {
		return fmt.Errorf("persist action result: %w", saveErr)
	}
	return a.reportResult(ctx, action, result)
}

func (a *Agent) reportResult(ctx context.Context, action Action, result storedResult) error {
	payload := resultPayload{ActionID: action.ID, Status: result.Status, Logs: result.Logs, SignedToken: action.SignedToken, ClaimToken: action.ClaimToken}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.Config.GatewayURL+"/agent/result", bytes.NewReader(encoded))
	if err != nil {
		return err
	}
	req.Header.Set("X-API-Key", a.Config.APIKey)
	req.Header.Set("X-Agent-ID", a.Config.AgentID)
	req.Header.Set("Content-Type", "application/json")
	resp, err := a.Client.Do(req)
	if err != nil {
		return err
	}
	body, readErr := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	_ = resp.Body.Close()
	if readErr != nil {
		return readErr
	}
	if resp.StatusCode == http.StatusConflict {
		return fmt.Errorf("result conflict (HTTP 409): %s", strings.TrimSpace(string(body)))
	}
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("result returned HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(body)))
	}
	a.mu.Lock()
	result.Reported = true
	a.state.Actions[action.ID] = result
	err = a.saveState()
	a.mu.Unlock()
	return err
}

func (a *Agent) startHeartbeat(ctx context.Context, action Action) <-chan struct{} {
	done := make(chan struct{})
	interval := 15 * time.Second
	if configured := strings.TrimSpace(a.Config.HeartbeatInterval); configured != "" {
		if parsed, err := time.ParseDuration(configured); err == nil && parsed > 0 {
			interval = parsed
		}
	} else if action.LeaseExpiresAt != nil {
		remaining := time.Until(*action.LeaseExpiresAt)
		if remaining > 3*time.Second {
			candidate := remaining / 3
			if candidate < interval {
				interval = candidate
			}
		}
	}
	go func() {
		defer close(done)
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				_ = a.sendHeartbeat(ctx, action)
			}
		}
	}()
	return done
}

func (a *Agent) sendHeartbeat(ctx context.Context, action Action) error {
	payload, err := json.Marshal(map[string]string{
		"action_id":   action.ID,
		"claim_token": action.ClaimToken,
	})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.Config.GatewayURL+"/agent/heartbeat", bytes.NewReader(payload))
	if err != nil {
		return err
	}
	req.Header.Set("X-API-Key", a.Config.APIKey)
	req.Header.Set("X-Agent-ID", a.Config.AgentID)
	req.Header.Set("Content-Type", "application/json")
	resp, err := a.Client.Do(req)
	if err != nil {
		return err
	}
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("heartbeat returned HTTP %d", resp.StatusCode)
	}
	return nil
}

func (a *Agent) loadState() error {
	data, err := os.ReadFile(a.Config.StateFile)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := json.Unmarshal(data, &a.state); err != nil {
		return fmt.Errorf("decode state file: %w", err)
	}
	if a.state.Actions == nil {
		a.state.Actions = map[string]storedResult{}
	}
	return nil
}

func (a *Agent) saveState() error {
	dir := filepath.Dir(a.Config.StateFile)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(a.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := a.Config.StateFile + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Rename(tmp, a.Config.StateFile); err != nil {
		return err
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
	return nil
}

func VerifySignature(action Action, secret string) bool {
	if secret == "" || action.SignedToken == "" {
		return false
	}
	mac := hmac.New(sha256.New, []byte(secret))
	params := action.Parameters
	if params == nil {
		params = map[string]string{}
	}
	parameters, _ := json.Marshal(params)
	_, _ = mac.Write([]byte(action.ID + "|" + action.AppID + "|" + action.ServiceID + "|" + action.Action + "|" + action.ExpiresAt.UTC().Truncate(time.Microsecond).Format(time.RFC3339Nano) + "|" + string(parameters)))
	expected := hex.EncodeToString(mac.Sum(nil))
	provided, err := hex.DecodeString(action.SignedToken)
	if err != nil {
		return false
	}
	expectedBytes, _ := hex.DecodeString(expected)
	return hmac.Equal(provided, expectedBytes)
}

func containsAction(actions []string, action string) bool {
	for _, candidate := range actions {
		if strings.EqualFold(strings.TrimSpace(candidate), strings.TrimSpace(action)) {
			return true
		}
	}
	return false
}

func errorString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}
