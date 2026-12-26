-- Aegis Migration: 005_incident_lifecycle.sql
-- Persisted incident lifecycle state owned by the Go control plane.

CREATE TABLE IF NOT EXISTS incidents (
    id VARCHAR(128) PRIMARY KEY,
    group_key VARCHAR(255) NOT NULL,
    state VARCHAR(32) NOT NULL,
    root_service_id VARCHAR(255) NOT NULL,
    affected_services JSONB NOT NULL DEFAULT '[]',
    fault_family VARCHAR(64) NOT NULL DEFAULT '',
    evidence JSONB NOT NULL DEFAULT '[]',
    open_windows INTEGER NOT NULL DEFAULT 3,
    close_windows INTEGER NOT NULL DEFAULT 5,
    bad_windows INTEGER NOT NULL DEFAULT 0,
    good_windows INTEGER NOT NULL DEFAULT 0,
    opened_at TIMESTAMP WITH TIME ZONE NULL,
    recovering_at TIMESTAMP WITH TIME ZONE NULL,
    closed_at TIMESTAMP WITH TIME ZONE NULL,
    last_updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_incidents_state ON incidents(state);
CREATE INDEX IF NOT EXISTS idx_incidents_group_key ON incidents(group_key);
