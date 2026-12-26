-- Aegis Migration: 009_per_agent_credentials.sql
-- Per-agent API key binding and encrypted per-agent signing secrets.

ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS agent_id VARCHAR(128) NOT NULL DEFAULT '';
ALTER TABLE api_keys ADD COLUMN IF NOT EXISTS signing_secret_enc TEXT NOT NULL DEFAULT '';
