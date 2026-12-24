# Outbound recovery agent

The recovery agent is a small Go process for hosts that should not accept inbound Aegis traffic. It polls `/agent/poll` over HTTPS using an application-scoped API key, verifies the server HMAC, checks a local service/action allowlist, runs an allowlisted Docker restart or Compose scale, and posts the signed result to `/agent/result`.

## Recovery-plan flow

Recovery plan approval alone does not enqueue a pull-agent action. The operator dispatches the approved plan through `/api/recovery/execute`. When the service recovery binding uses `executor: agent`, Aegis resolves the configured `agentAppId` and `agentServiceId`, checks that the application service is in `execute` or `auto_low` mode and allows the action, then creates an `APPROVED` queued action. `/agent/poll` changes it to `DISPATCHED`. A signed agent result changes the attempt record to `AgentSucceeded` or `AgentFailed`; it does not mark service recovery verified.

Register an application with the target service and the permitted actions. Store the one-time application API key securely. Configure the topology service recovery binding with `executor: agent`, the application ID in `agentAppId`, the matching app service ID in `agentServiceId`, and the owner-side action allowlist in `allowedActions`. For example:

```json
{
  "executor": "agent",
  "agentAppId": "app-example",
  "agentServiceId": "api-worker",
  "allowedActions": ["restart", "scale_up"]
}
```

## Local agent configuration

Copy `examples/recovery-agent/agent.json` and edit its local target mapping. The `targets` map is the agent's independent allowlist. Restart uses its configured container name. Scale requires Compose files and a service name and enforces the local replica bounds before running Docker.

Set `AEGIS_AGENT_API_KEY`, `AEGIS_AGENT_APP_ID`, and `AEGIS_ACTION_SIGNING_SECRET` in the agent environment. Set the same strong signing secret for the API gateway and the agent. The agent rejects startup if required secrets or application identity are missing.

Build and run the optional Docker Compose agent without publishing an inbound port:

```powershell
$env:AEGIS_AGENT_API_KEY = '<one-time application API key>'
$env:AEGIS_AGENT_APP_ID = 'app-example'
$env:AEGIS_ACTION_SIGNING_SECRET = '<shared signing secret>'
docker compose -f docker-compose.yml -f docker-compose.memory-leak.yml -f docker-compose.recovery-agent.yml --profile full --profile memory-leak --profile recovery-agent up --build -d recovery-agent
```

The agent opens outbound HTTP requests to Aegis and has no listening socket or published port. The Compose example mounts the Docker socket because Docker commands run on the agent's host; keep the local target map narrow and protect the host socket accordingly. The agent persists processed action IDs in its state file so repeated polls do not rerun a command. If posting a result fails after a command, it retries the stored result without executing the command again.

Signatures cover the action ID, app ID, service ID, action, expiry, and parameters. Server-side app permissions and the agent's local allowlist both have to permit execution.
