package routes

import "testing"

func TestInternalHostAllowlistMatchesExactHost(t *testing.T) {
	t.Setenv("AEGIS_ALLOW_INTERNAL_METRICS", "false")
	t.Setenv("AEGIS_INTERNAL_HOST_ALLOWLIST", "memory-leak-demo, another-demo")
	if !isInternalHostAllowlisted("memory-leak-demo") {
		t.Fatal("configured exact hostname should be allowed")
	}
	if isInternalHostAllowlisted("memory-leak-demo.attacker.invalid") {
		t.Fatal("allowlist must not match hostname suffixes")
	}
}
