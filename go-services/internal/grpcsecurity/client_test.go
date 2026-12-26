package grpcsecurity

import "testing"

func TestClientCredentialsFailClosedInProduction(t *testing.T) {
	t.Setenv("AEGIS_ENV", "production")
	t.Setenv("AEGIS_GRPC_CA_FILE", "")
	t.Setenv("AEGIS_GRPC_CLIENT_CERT_FILE", "")
	t.Setenv("AEGIS_GRPC_CLIENT_KEY_FILE", "")
	if _, err := ClientCredentials(); err == nil {
		t.Fatal("production gRPC accepted missing mTLS files")
	}
}
