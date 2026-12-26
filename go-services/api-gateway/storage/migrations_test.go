package storage

import (
	"context"
	"database/sql"
	"os"
	"slices"
	"testing"

	"github.com/aegis/go-services/api-gateway/migrations"
)

func TestAllMigrationsEmbeddedInOrder(t *testing.T) {
	files, err := migrations.ListSQLFiles()
	if err != nil {
		t.Fatalf("ListSQLFiles: %v", err)
	}
	required := []string{
		"001_phase1_security.sql",
		"002_phase2_recovery.sql",
		"003_phase3_dynamic_topology.sql",
		"004_service_dependency_builder.sql",
		"005_incident_lifecycle.sql",
		"006_agent_claim_lease.sql",
		"007_action_proposer.sql",
		"008_audit_chain.sql",
	}
	for _, req := range required {
		if !slices.Contains(files, req) {
			t.Fatalf("expected migration %q to be embedded, got %v", req, files)
		}
	}
	if !slices.IsSorted(files) {
		t.Fatalf("expected migrations to be sorted, got %v", files)
	}
}

func TestPostgresMigrationsFreshAndExistingDBPreservesData(t *testing.T) {
	dsn := os.Getenv("AEGIS_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("AEGIS_TEST_POSTGRES_DSN not set; skipping live Postgres migration test")
	}

	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("sql.Open: %v", err)
	}
	defer func() { _ = db.Close() }()

	ctx := context.Background()
	// Simulate an existing pre-005/006 database with existing data.
	_, err = db.ExecContext(ctx, `
		DROP TABLE IF EXISTS incidents CASCADE;
		DROP TABLE IF EXISTS aegis_schema_migrations CASCADE;
		ALTER TABLE IF EXISTS queued_actions DROP COLUMN IF EXISTS claimed_by;
		ALTER TABLE IF EXISTS queued_actions DROP COLUMN IF EXISTS lease_expires_at;
		ALTER TABLE IF EXISTS queued_actions DROP COLUMN IF EXISTS claim_token;
	`)
	if err != nil {
		t.Fatalf("prepare existing DB state: %v", err)
	}

	// Ensure existing application row survives migration.
	_, err = db.ExecContext(ctx, `
		CREATE TABLE IF NOT EXISTS applications (
			id VARCHAR(128) PRIMARY KEY,
			name VARCHAR(255) NOT NULL,
			services JSONB NOT NULL DEFAULT '[]',
			created_by VARCHAR(128) NOT NULL DEFAULT '',
			created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
		);
		INSERT INTO applications (id, name, services, created_by)
		VALUES ('app-pre-mig', 'Pre-Migration App', '[]', 'test')
		ON CONFLICT (id) DO NOTHING;
	`)
	if err != nil {
		t.Fatalf("seed pre-migration row: %v", err)
	}

	store, err := NewPostgresStore(dsn)
	if err != nil {
		t.Fatalf("NewPostgresStore on existing DB: %v", err)
	}
	defer func() { _ = store.Close() }()

	// Verify 005_incident_lifecycle.sql created incidents table.
	var incidentsExists bool
	if err := db.QueryRowContext(ctx, `SELECT to_regclass('public.incidents') IS NOT NULL`).Scan(&incidentsExists); err != nil || !incidentsExists {
		t.Fatalf("expected incidents table after migration (exists=%v err=%v)", incidentsExists, err)
	}

	// Verify 006_agent_claim_lease.sql added claim/lease columns.
	var colCount int
	if err := db.QueryRowContext(ctx, `
		SELECT COUNT(*) FROM information_schema.columns
		WHERE table_name = 'queued_actions' AND column_name IN ('claimed_by', 'lease_expires_at', 'claim_token')
	`).Scan(&colCount); err != nil || colCount != 3 {
		t.Fatalf("expected 3 claim/lease columns on queued_actions, got %d (err=%v)", colCount, err)
	}

	// Verify existing row was preserved.
	var appName string
	if err := db.QueryRowContext(ctx, `SELECT name FROM applications WHERE id = 'app-pre-mig'`).Scan(&appName); err != nil || appName != "Pre-Migration App" {
		t.Fatalf("expected pre-migration row preserved, got name=%q err=%v", appName, err)
	}
}
