package recoveryagent

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Action struct {
	ID          string            `json:"id"`
	AppID       string            `json:"app_id"`
	ServiceID   string            `json:"service_id"`
	Action      string            `json:"action"`
	State       string            `json:"state"`
	ExpiresAt   time.Time         `json:"expires_at"`
	SignedToken string            `json:"signed_token"`
	Parameters  map[string]string `json:"parameters,omitempty"`
}

type Target struct {
	Container       string   `json:"container,omitempty"`
	ComposeFile     string   `json:"compose_file,omitempty"`
	ComposeFiles    []string `json:"compose_files,omitempty"`
	ComposeProject  string   `json:"compose_project,omitempty"`
	ComposeProfiles []string `json:"compose_profiles,omitempty"`
	ComposeService  string   `json:"compose_service,omitempty"`
	AllowedActions  []string `json:"allowed_actions"`
	MinReplicas     int      `json:"min_replicas,omitempty"`
	MaxReplicas     int      `json:"max_replicas,omitempty"`
}

type Config struct {
	GatewayURL    string            `json:"gateway_url"`
	APIKey        string            `json:"api_key,omitempty"`
	AppID         string            `json:"app_id"`
	SigningSecret string            `json:"signing_secret,omitempty"`
	PollInterval  string            `json:"poll_interval,omitempty"`
	StateFile     string            `json:"state_file"`
	Targets       map[string]Target `json:"targets"`
}

type CommandRunner interface {
	Run(context.Context, string, ...string) (string, error)
}

type resultPayload struct {
	ActionID    string `json:"action_id"`
	Status      string `json:"status"`
	Logs        string `json:"logs"`
	SignedToken string `json:"signed_token"`
}

type storedResult struct {
	Status   string `json:"status,omitempty"`
	Logs     string `json:"logs,omitempty"`
	Reported bool   `json:"reported,omitempty"`
	Started  bool   `json:"started,omitempty"`
}

type stateFile struct {
	Actions map[string]storedResult `json:"actions"`
}

type Agent struct {
	Config Config
	Client *http.Client
	Runner CommandRunner
	mu     sync.Mutex
	state  stateFile
}

func New(config Config, client *http.Client, runner CommandRunner) (*Agent, error) {
	if strings.TrimSpace(config.GatewayURL) == "" || strings.TrimSpace(config.APIKey) == "" || strings.TrimSpace(config.AppID) == "" || strings.TrimSpace(config.SigningSecret) == "" || strings.TrimSpace(config.StateFile) == "" {
		return nil, errors.New("gateway_url, api_key, app_id, signing_secret, and state_file are required")
	}
	if len(config.Targets) == 0 {
		return nil, errors.New("at least one local target is required")
	}
	config.GatewayURL = strings.TrimRight(config.GatewayURL, "/")
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	if runner == nil {
		runner = OSCommandRunner{}
	}
	agent := &Agent{Config: config, Client: client, Runner: runner, state: stateFile{Actions: map[string]storedResult{}}}
	if err := agent.loadState(); err != nil {
		return nil, err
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
	if config.APIKey == "" {
		config.APIKey = os.Getenv("AEGIS_AGENT_API_KEY")
	}
	if config.AppID == "" {
		config.AppID = os.Getenv("AEGIS_AGENT_APP_ID")
	}
	if config.SigningSecret == "" {
		config.SigningSecret = os.Getenv("AEGIS_ACTION_SIGNING_SECRET")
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
	if action.ID == "" || !action.ExpiresAt.After(time.Now()) {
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
		if prior.Status != "" && !prior.Reported {
			return a.reportResult(ctx, action, prior)
		}
		return nil
	}

	result := storedResult{Status: "FAILED"}
	target, allowed := a.Config.Targets[action.ServiceID]
	if !allowed || !containsAction(target.AllowedActions, action.Action) {
		result.Logs = "local allowlist rejected service/action"
	} else if output, runErr := ExecuteDockerAction(ctx, a.Runner, target, action); runErr != nil {
		result.Logs = output + errorString(runErr)
	} else {
		result.Status = "SUCCEEDED"
		result.Logs = output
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
	payload := resultPayload{ActionID: action.ID, Status: result.Status, Logs: result.Logs, SignedToken: action.SignedToken}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, a.Config.GatewayURL+"/agent/result", bytes.NewReader(encoded))
	if err != nil {
		return err
	}
	req.Header.Set("X-API-Key", a.Config.APIKey)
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
	if err := os.MkdirAll(filepath.Dir(a.Config.StateFile), 0o700); err != nil {
		return err
	}
	data, err := json.MarshalIndent(a.state, "", "  ")
	if err != nil {
		return err
	}
	tmp := a.Config.StateFile + ".tmp"
	if err := os.WriteFile(tmp, data, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, a.Config.StateFile)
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

func ExecuteDockerAction(ctx context.Context, runner CommandRunner, target Target, action Action) (string, error) {
	if runner == nil {
		return "", errors.New("Docker command runner is not configured")
	}
	switch strings.ToUpper(strings.TrimSpace(action.Action)) {
	case "RESTART":
		if target.Container == "" {
			return "", errors.New("local allowlist has no Docker container")
		}
		return runner.Run(ctx, "docker", "restart", target.Container)
	case "SCALE", "SCALE_UP":
		composeFiles := target.ComposeFiles
		if len(composeFiles) == 0 && target.ComposeFile != "" {
			composeFiles = []string{target.ComposeFile}
		}
		if len(composeFiles) == 0 || target.ComposeService == "" {
			return "", errors.New("local allowlist has no Compose file/service")
		}
		replicas, err := strconv.Atoi(action.Parameters["replicas"])
		if err != nil || replicas < 1 || target.MaxReplicas > 0 && replicas > target.MaxReplicas || target.MinReplicas > 0 && replicas < target.MinReplicas {
			return "", errors.New("replicas is outside the local allowlist range")
		}
		args := []string{"compose"}
		for _, profile := range target.ComposeProfiles {
			args = append(args, "--profile", profile)
		}
		for _, composeFile := range composeFiles {
			args = append(args, "-f", composeFile)
		}
		if target.ComposeProject != "" {
			args = append(args, "-p", target.ComposeProject)
		}
		args = append(args, "up", "-d", "--no-deps", "--scale", target.ComposeService+"="+strconv.Itoa(replicas), target.ComposeService)
		return runner.Run(ctx, "docker", args...)
	default:
		return "", fmt.Errorf("unsupported Docker action %q", action.Action)
	}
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
