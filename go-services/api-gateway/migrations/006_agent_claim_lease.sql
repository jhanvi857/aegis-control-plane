-- Aegis Migration: 006_agent_claim_lease.sql
-- Atomic agent action claims, leases, and per-claim tokens.

CREATE TABLE IF NOT EXISTS applications (
    id VARCHAR(128) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    services JSONB NOT NULL DEFAULT '[]',
    created_by VARCHAR(255) NOT NULL DEFAULT '',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS created_by VARCHAR(255) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS queued_actions (
    id VARCHAR(128) PRIMARY KEY,
    app_id VARCHAR(128) NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    service_id VARCHAR(128) NOT NULL,
    action VARCHAR(64) NOT NULL,
    risk_level VARCHAR(32) NOT NULL,
    evidence JSONB,
    expected_effect TEXT,
    state VARCHAR(32) NOT NULL,
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
    approved_by VARCHAR(255),
    approved_at TIMESTAMP WITH TIME ZONE,
    signed_token TEXT NOT NULL,
    parameters JSONB,
    eta_seconds BIGINT NOT NULL DEFAULT 30,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    result_logs TEXT
);

ALTER TABLE queued_actions ADD COLUMN IF NOT EXISTS claimed_by VARCHAR(255) NOT NULL DEFAULT '';
ALTER TABLE queued_actions ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMP WITH TIME ZONE NULL;
ALTER TABLE queued_actions ADD COLUMN IF NOT EXISTS claim_token VARCHAR(128) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_queued_actions_claim ON queued_actions(app_id, state, claimed_by);
