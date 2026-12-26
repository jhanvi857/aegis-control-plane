package httpsecurity

import "testing"

func TestInternalHTTPRequiresMTLSFilesInProduction(t *testing.T) {
	t.Setenv("AEGIS_ENV", "production")
	t.Setenv("AEGIS_INTERNAL_CA_FILE", "")
	t.Setenv("AEGIS_INTERNAL_CLIENT_CERT_FILE", "")
	t.Setenv("AEGIS_INTERNAL_CLIENT_KEY_FILE", "")
	if _, err := Client(0); err == nil {
		t.Fatal("production internal HTTP accepted missing mTLS files")
	}
	t.Setenv("AEGIS_INTERNAL_SERVER_CERT_FILE", "")
	t.Setenv("AEGIS_INTERNAL_SERVER_KEY_FILE", "")
	if _, err := ServerTLSConfig(); err == nil {
		t.Fatal("production internal HTTP server accepted missing mTLS files")
	}
}
