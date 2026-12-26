package routes

import (
	"testing"

	"github.com/aegis/go-services/api-gateway/safehttp"
)

func TestInternalHostAllowlistMatchesExactHost(t *testing.T) {
	t.Setenv("AEGIS_ALLOW_INTERNAL_METRICS", "false")
	t.Setenv("AEGIS_INTERNAL_HOST_ALLOWLIST", "memory-leak-demo, another-demo")
	if err := safehttp.ValidateURL("http://memory-leak-demo"); err != nil {
		t.Fatal("configured exact hostname should be allowed")
	}
	if err := safehttp.ValidateURL("http://memory-leak-demo.attacker.invalid"); err == nil {
		t.Fatal("allowlist must not match hostname suffixes")
	}
}
