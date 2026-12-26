package safehttp

import "testing"

func TestValidateURLBlocksPrivateAndCredentialedTargets(t *testing.T) {
	t.Setenv("AEGIS_ALLOW_INTERNAL_METRICS", "false")
	t.Setenv("AEGIS_INTERNAL_HOST_ALLOWLIST", "")
	for _, target := range []string{
		"http://127.0.0.1/metrics",
		"http://169.254.169.254/latest/meta-data/",
		"http://10.0.0.12/metrics",
		"http://user:pass@example.com/metrics",
		"file:///etc/passwd",
	} {
		if err := ValidateURL(target); err == nil {
			t.Errorf("ValidateURL(%q) unexpectedly succeeded", target)
		}
	}
}

func TestInternalAllowlistUsesExactHost(t *testing.T) {
	t.Setenv("AEGIS_ALLOW_INTERNAL_METRICS", "false")
	t.Setenv("AEGIS_INTERNAL_HOST_ALLOWLIST", "metrics-internal")
	if err := ValidateURL("http://metrics-internal:9090/metrics"); err != nil {
		t.Fatalf("exact internal host was rejected: %v", err)
	}
	if err := ValidateURL("http://metrics-internal.attacker.invalid:9090/metrics"); err == nil {
		t.Fatal("hostname suffix unexpectedly inherited allowlist permission")
	}
}
