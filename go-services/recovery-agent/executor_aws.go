package recoveryagent

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	awsconfig "github.com/aws/aws-sdk-go-v2/config"
	"github.com/aws/aws-sdk-go-v2/service/autoscaling"
	"github.com/aws/aws-sdk-go-v2/service/ecs"
	"github.com/aws/aws-sdk-go-v2/service/ssm"
	ssmtypes "github.com/aws/aws-sdk-go-v2/service/ssm/types"
)

type ECSClient interface {
	UpdateService(ctx context.Context, params *ecs.UpdateServiceInput, optFns ...func(*ecs.Options)) (*ecs.UpdateServiceOutput, error)
}

type SSMClient interface {
	SendCommand(ctx context.Context, params *ssm.SendCommandInput, optFns ...func(*ssm.Options)) (*ssm.SendCommandOutput, error)
	GetCommandInvocation(ctx context.Context, params *ssm.GetCommandInvocationInput, optFns ...func(*ssm.Options)) (*ssm.GetCommandInvocationOutput, error)
}

type AutoScalingClient interface {
	SetDesiredCapacity(ctx context.Context, params *autoscaling.SetDesiredCapacityInput, optFns ...func(*autoscaling.Options)) (*autoscaling.SetDesiredCapacityOutput, error)
}

func loadAWSConfig(ctx context.Context, region string) (aws.Config, error) {
	opts := []func(*awsconfig.LoadOptions) error{}
	if r := strings.TrimSpace(region); r != "" {
		opts = append(opts, awsconfig.WithRegion(r))
	}
	return awsconfig.LoadDefaultConfig(ctx, opts...)
}

// AWSECSExecutor executes locally allowlisted ECS service restarts and scaling.
type AWSECSExecutor struct {
	ClientFactory func(ctx context.Context, region string) (ECSClient, error)
}

func (AWSECSExecutor) Name() string {
	return "aws-ecs"
}

func (e AWSECSExecutor) Execute(ctx context.Context, _ CommandRunner, target Target, action Action) (string, error) {
	cluster := strings.TrimSpace(target.ECSCluster)
	service := strings.TrimSpace(target.ECSService)
	if cluster == "" || service == "" {
		return "", errors.New("local allowlist requires ecs_cluster and ecs_service")
	}
	client, err := e.getClient(ctx, target.AWSRegion)
	if err != nil {
		return "", fmt.Errorf("aws ecs client: %w", err)
	}

	switch strings.ToUpper(strings.TrimSpace(action.Action)) {
	case "RESTART":
		_, err := client.UpdateService(ctx, &ecs.UpdateServiceInput{
			Cluster:            aws.String(cluster),
			Service:            aws.String(service),
			ForceNewDeployment: true,
		})
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("forced new deployment for ECS service %s in cluster %s", service, cluster), nil

	case "SCALE", "SCALE_UP":
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		_, err = client.UpdateService(ctx, &ecs.UpdateServiceInput{
			Cluster:      aws.String(cluster),
			Service:      aws.String(service),
			DesiredCount: aws.Int32(int32(replicas)),
		})
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("scaled ECS service %s in cluster %s to desiredCount=%d", service, cluster, replicas), nil

	default:
		return "", fmt.Errorf("unsupported AWS ECS action %q", action.Action)
	}
}

func (e AWSECSExecutor) getClient(ctx context.Context, region string) (ECSClient, error) {
	if e.ClientFactory != nil {
		return e.ClientFactory(ctx, region)
	}
	cfg, err := loadAWSConfig(ctx, region)
	if err != nil {
		return nil, err
	}
	return ecs.NewFromConfig(cfg), nil
}

// AWSEC2Executor restarts allowlisted systemd units on EC2 via SSM Run Command
// and scales EC2 capacity via Auto Scaling Groups.
type AWSEC2Executor struct {
	SSMFactory   func(ctx context.Context, region string) (SSMClient, error)
	ASGFactory   func(ctx context.Context, region string) (AutoScalingClient, error)
	PollInterval time.Duration
}

func (AWSEC2Executor) Name() string {
	return "aws-ec2"
}

func (e AWSEC2Executor) Execute(ctx context.Context, _ CommandRunner, target Target, action Action) (string, error) {
	switch strings.ToUpper(strings.TrimSpace(action.Action)) {
	case "RESTART":
		instanceID := strings.TrimSpace(target.EC2InstanceID)
		unit := strings.TrimSpace(target.SystemdUnit)
		if instanceID == "" || !isValidSystemdUnit(unit) {
			return "", errors.New("local allowlist requires ec2_instance_id and valid systemd_unit")
		}
		ssmClient, err := e.getSSMClient(ctx, target.AWSRegion)
		if err != nil {
			return "", fmt.Errorf("aws ssm client: %w", err)
		}
		sendOut, err := ssmClient.SendCommand(ctx, &ssm.SendCommandInput{
			DocumentName: aws.String("AWS-RunShellScript"),
			InstanceIds:  []string{instanceID},
			Parameters: map[string][]string{
				"commands": {"systemctl restart " + unit},
			},
			Comment: aws.String("Aegis recovery restart for " + unit),
		})
		if err != nil {
			return "", err
		}
		if sendOut.Command == nil || aws.ToString(sendOut.Command.CommandId) == "" {
			return "", errors.New("ssm SendCommand returned empty CommandId")
		}
		cmdID := aws.ToString(sendOut.Command.CommandId)
		return e.waitForSSMCommand(ctx, ssmClient, cmdID, instanceID)

	case "SCALE", "SCALE_UP":
		asgName := strings.TrimSpace(target.AutoScalingGroup)
		if asgName == "" {
			return "", errors.New("local allowlist requires autoscaling_group")
		}
		replicas, err := parseBoundedReplicas(target, action)
		if err != nil {
			return "", err
		}
		asgClient, err := e.getASGClient(ctx, target.AWSRegion)
		if err != nil {
			return "", fmt.Errorf("aws autoscaling client: %w", err)
		}
		_, err = asgClient.SetDesiredCapacity(ctx, &autoscaling.SetDesiredCapacityInput{
			AutoScalingGroupName: aws.String(asgName),
			DesiredCapacity:      aws.Int32(int32(replicas)),
			HonorCooldown:        aws.Bool(false),
		})
		if err != nil {
			return "", err
		}
		return fmt.Sprintf("set Auto Scaling group %s desired capacity to %d", asgName, replicas), nil

	default:
		return "", fmt.Errorf("unsupported AWS EC2 action %q", action.Action)
	}
}

func (e AWSEC2Executor) waitForSSMCommand(ctx context.Context, client SSMClient, commandID, instanceID string) (string, error) {
	interval := e.PollInterval
	if interval <= 0 {
		interval = time.Second
	}
	for {
		inv, err := client.GetCommandInvocation(ctx, &ssm.GetCommandInvocationInput{
			CommandId:  aws.String(commandID),
			InstanceId: aws.String(instanceID),
		})
		if err == nil {
			switch inv.Status {
			case ssmtypes.CommandInvocationStatusSuccess:
				return fmt.Sprintf("ssm command %s succeeded on %s: %s", commandID, instanceID, strings.TrimSpace(aws.ToString(inv.StandardOutputContent))), nil
			case ssmtypes.CommandInvocationStatusFailed,
				ssmtypes.CommandInvocationStatusCancelled,
				ssmtypes.CommandInvocationStatusTimedOut,
				ssmtypes.CommandInvocationStatusCancelling:
				return "", fmt.Errorf("ssm command %s on %s ended with status %s: %s", commandID, instanceID, inv.Status, strings.TrimSpace(aws.ToString(inv.StandardErrorContent)))
			}
		}
		timer := time.NewTimer(interval)
		select {
		case <-ctx.Done():
			timer.Stop()
			return "", fmt.Errorf("ssm command %s on %s timed out: %w", commandID, instanceID, ctx.Err())
		case <-timer.C:
		}
	}
}

func (e AWSEC2Executor) getSSMClient(ctx context.Context, region string) (SSMClient, error) {
	if e.SSMFactory != nil {
		return e.SSMFactory(ctx, region)
	}
	cfg, err := loadAWSConfig(ctx, region)
	if err != nil {
		return nil, err
	}
	return ssm.NewFromConfig(cfg), nil
}

func (e AWSEC2Executor) getASGClient(ctx context.Context, region string) (AutoScalingClient, error) {
	if e.ASGFactory != nil {
		return e.ASGFactory(ctx, region)
	}
	cfg, err := loadAWSConfig(ctx, region)
	if err != nil {
		return nil, err
	}
	return autoscaling.NewFromConfig(cfg), nil
}

func parseBoundedReplicas(target Target, action Action) (int, error) {
	if target.MinReplicas < 1 || target.MaxReplicas < target.MinReplicas {
		return 0, errors.New("local allowlist requires explicit valid min/max replica bounds")
	}
	replicas, err := strconv.Atoi(action.Parameters["replicas"])
	if err != nil || replicas < target.MinReplicas || replicas > target.MaxReplicas {
		return 0, errors.New("replicas is outside the local allowlist range")
	}
	return replicas, nil
}

func isValidSystemdUnit(unit string) bool {
	if unit == "" || strings.ContainsAny(unit, " \t\r\n/\\;|&$`'\"<>") {
		return false
	}
	return true
}
