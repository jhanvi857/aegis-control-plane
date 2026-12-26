package recoveryagent

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/service/autoscaling"
	"github.com/aws/aws-sdk-go-v2/service/ecs"
	ecstypes "github.com/aws/aws-sdk-go-v2/service/ecs/types"
	"github.com/aws/aws-sdk-go-v2/service/ssm"
	ssmtypes "github.com/aws/aws-sdk-go-v2/service/ssm/types"
)

type fakeECSClient struct {
	lastInput *ecs.UpdateServiceInput
	err       error
}

func (f *fakeECSClient) UpdateService(_ context.Context, params *ecs.UpdateServiceInput, _ ...func(*ecs.Options)) (*ecs.UpdateServiceOutput, error) {
	f.lastInput = params
	if f.err != nil {
		return nil, f.err
	}
	return &ecs.UpdateServiceOutput{
		Service: &ecstypes.Service{ServiceName: params.Service},
	}, nil
}

type fakeSSMClient struct {
	lastSend *ssm.SendCommandInput
	statuses []ssmtypes.CommandInvocationStatus
	calls    int
}

func (f *fakeSSMClient) SendCommand(_ context.Context, params *ssm.SendCommandInput, _ ...func(*ssm.Options)) (*ssm.SendCommandOutput, error) {
	f.lastSend = params
	return &ssm.SendCommandOutput{
		Command: &ssmtypes.Command{CommandId: aws.String("cmd-123")},
	}, nil
}

func (f *fakeSSMClient) GetCommandInvocation(_ context.Context, _ *ssm.GetCommandInvocationInput, _ ...func(*ssm.Options)) (*ssm.GetCommandInvocationOutput, error) {
	idx := f.calls
	if idx >= len(f.statuses) {
		idx = len(f.statuses) - 1
	}
	f.calls++
	st := ssmtypes.CommandInvocationStatusSuccess
	if idx >= 0 && len(f.statuses) > 0 {
		st = f.statuses[idx]
	}
	return &ssm.GetCommandInvocationOutput{
		Status:                st,
		StandardOutputContent: aws.String("restarted ok"),
	}, nil
}

type fakeASGClient struct {
	lastInput *autoscaling.SetDesiredCapacityInput
}

func (f *fakeASGClient) SetDesiredCapacity(_ context.Context, params *autoscaling.SetDesiredCapacityInput, _ ...func(*autoscaling.Options)) (*autoscaling.SetDesiredCapacityOutput, error) {
	f.lastInput = params
	return &autoscaling.SetDesiredCapacityOutput{}, nil
}

func TestAWSECSExecutorRestartAndScale(t *testing.T) {
	ecsFake := &fakeECSClient{}
	exec := AWSECSExecutor{
		ClientFactory: func(context.Context, string) (ECSClient, error) { return ecsFake, nil },
	}
	if exec.Name() != "aws-ecs" {
		t.Fatalf("expected executor name aws-ecs, got %q", exec.Name())
	}

	target := Target{
		Executor:       "aws-ecs",
		AWSRegion:      "us-east-1",
		ECSCluster:     "prod-cluster",
		ECSService:     "orders-svc",
		AllowedActions: []string{"RESTART", "SCALE"},
		MinReplicas:    1,
		MaxReplicas:    6,
	}

	out, err := exec.Execute(context.Background(), nil, target, Action{Action: "RESTART"})
	if err != nil {
		t.Fatalf("ECS restart failed: %v", err)
	}
	if !strings.Contains(out, "orders-svc") || !ecsFake.lastInput.ForceNewDeployment {
		t.Fatalf("expected ForceNewDeployment=true for orders-svc, got out=%q input=%+v", out, ecsFake.lastInput)
	}

	out, err = exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "4"}})
	if err != nil {
		t.Fatalf("ECS scale failed: %v", err)
	}
	if ecsFake.lastInput.DesiredCount == nil || *ecsFake.lastInput.DesiredCount != 4 {
		t.Fatalf("expected DesiredCount=4, got %+v", ecsFake.lastInput.DesiredCount)
	}

	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "10"}}); err == nil {
		t.Fatal("expected error when replicas exceeds MaxReplicas")
	}
}

func TestAWSEC2ExecutorRestartViaSSMAndScaleViaAutoScaling(t *testing.T) {
	ssmFake := &fakeSSMClient{statuses: []ssmtypes.CommandInvocationStatus{
		ssmtypes.CommandInvocationStatusInProgress,
		ssmtypes.CommandInvocationStatusSuccess,
	}}
	asgFake := &fakeASGClient{}
	exec := AWSEC2Executor{
		SSMFactory:   func(context.Context, string) (SSMClient, error) { return ssmFake, nil },
		ASGFactory:   func(context.Context, string) (AutoScalingClient, error) { return asgFake, nil },
		PollInterval: 5 * time.Millisecond,
	}
	if exec.Name() != "aws-ec2" {
		t.Fatalf("expected executor name aws-ec2, got %q", exec.Name())
	}

	target := Target{
		Executor:         "aws-ec2",
		AWSRegion:        "us-east-1",
		EC2InstanceID:    "i-0abc123def456",
		SystemdUnit:      "aegis-worker.service",
		AutoScalingGroup: "prod-worker-asg",
		AllowedActions:   []string{"RESTART", "SCALE"},
		MinReplicas:      1,
		MaxReplicas:      5,
	}

	out, err := exec.Execute(context.Background(), nil, target, Action{Action: "RESTART"})
	if err != nil {
		t.Fatalf("EC2 SSM restart failed: %v", err)
	}
	if !strings.Contains(out, "i-0abc123def456") || aws.ToString(ssmFake.lastSend.DocumentName) != "AWS-RunShellScript" {
		t.Fatalf("unexpected SSM invocation: out=%q send=%+v", out, ssmFake.lastSend)
	}
	if ssmFake.calls < 2 {
		t.Fatalf("expected SSM polling until Success, got %d calls", ssmFake.calls)
	}

	if _, err := exec.Execute(context.Background(), nil, target, Action{Action: "SCALE", Parameters: map[string]string{"replicas": "3"}}); err != nil {
		t.Fatalf("ASG scale failed: %v", err)
	}
	if asgFake.lastInput == nil || aws.ToString(asgFake.lastInput.AutoScalingGroupName) != "prod-worker-asg" || aws.ToInt32(asgFake.lastInput.DesiredCapacity) != 3 {
		t.Fatalf("unexpected ASG SetDesiredCapacity input: %+v", asgFake.lastInput)
	}

	// Reject shell injection in SystemdUnit
	badTarget := target
	badTarget.SystemdUnit = "aegis.service; rm -rf /"
	if _, err := exec.Execute(context.Background(), nil, badTarget, Action{Action: "RESTART"}); err == nil {
		t.Fatal("expected error for invalid systemd_unit")
	}
}

func TestAWSEC2ExecutorSSMTimeoutAndAgentDispatch(t *testing.T) {
	ssmFake := &fakeSSMClient{statuses: []ssmtypes.CommandInvocationStatus{ssmtypes.CommandInvocationStatusInProgress}}
	exec := AWSEC2Executor{
		SSMFactory:   func(context.Context, string) (SSMClient, error) { return ssmFake, nil },
		ASGFactory:   func(context.Context, string) (AutoScalingClient, error) { return &fakeASGClient{}, nil },
		PollInterval: 5 * time.Millisecond,
	}

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Millisecond)
	defer cancel()
	if _, err := exec.Execute(ctx, nil, Target{
		Executor:       "aws-ec2",
		AWSRegion:      "us-east-1",
		EC2InstanceID:  "i-0abc123def456",
		SystemdUnit:    "aegis-worker.service",
		AllowedActions: []string{"RESTART"},
	}, Action{Action: "RESTART"}); err == nil {
		t.Fatal("expected timeout error when SSM command stays InProgress")
	}

	// Verify end-to-end Agent dispatch to aws-ecs
	secret := "phase6-aws-secret"
	action := Action{
		ID:         "plan-ecs-1",
		AppID:      "app-aws",
		ServiceID:  "ecs-orders",
		Action:     "RESTART",
		State:      "DISPATCHED",
		ExpiresAt:  time.Now().UTC().Add(time.Minute),
		Parameters: map[string]string{},
	}
	action = testLeasedAction(action)
	params, _ := json.Marshal(action.Parameters)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(action.ID + "|" + action.AppID + "|" + action.ServiceID + "|" + action.Action + "|" + action.ExpiresAt.UTC().Truncate(time.Microsecond).Format(time.RFC3339Nano) + "|" + string(params)))
	action.SignedToken = hex.EncodeToString(mac.Sum(nil))

	var reportedStatus string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/agent/poll":
			_ = json.NewEncoder(w).Encode([]Action{action})
		case "/agent/result":
			var res resultPayload
			_ = json.NewDecoder(r.Body).Decode(&res)
			reportedStatus = res.Status
			w.WriteHeader(http.StatusOK)
		}
	}))
	defer server.Close()

	agent, err := New(Config{
		GatewayURL:    server.URL,
		APIKey:        "app-key",
		AppID:         action.AppID,
		SigningSecret: secret,
		ActionTimeout: "2s",
		StateFile:     filepath.Join(t.TempDir(), "state.json"),
		Targets: map[string]Target{
			"ecs-orders": {
				Executor:       "aws-ecs",
				AWSRegion:      "us-east-1",
				ECSCluster:     "prod",
				ECSService:     "orders",
				AllowedActions: []string{"RESTART"},
			},
		},
	}, server.Client(), nil)
	if err != nil {
		t.Fatal(err)
	}
	agent.Executors["aws-ecs"] = AWSECSExecutor{
		ClientFactory: func(context.Context, string) (ECSClient, error) { return &fakeECSClient{}, nil },
	}
	if err := agent.PollOnce(context.Background()); err != nil {
		t.Fatalf("PollOnce error: %v", err)
	}
	if reportedStatus != "SUCCEEDED" {
		t.Fatalf("expected SUCCEEDED, got %q", reportedStatus)
	}
}
