package grpcsecurity

import (
	"crypto/tls"
	"crypto/x509"
	"errors"
	"os"
	"strings"

	"google.golang.org/grpc/credentials"
	"google.golang.org/grpc/credentials/insecure"
)

// ClientCredentials requires mutual TLS in production. Local development may
// use plaintext only when AEGIS_ENV is not production.
func ClientCredentials() (credentials.TransportCredentials, error) {
	if !strings.EqualFold(os.Getenv("AEGIS_ENV"), "production") {
		return insecure.NewCredentials(), nil
	}
	caPath := strings.TrimSpace(os.Getenv("AEGIS_GRPC_CA_FILE"))
	certPath := strings.TrimSpace(os.Getenv("AEGIS_GRPC_CLIENT_CERT_FILE"))
	keyPath := strings.TrimSpace(os.Getenv("AEGIS_GRPC_CLIENT_KEY_FILE"))
	if caPath == "" || certPath == "" || keyPath == "" {
		return nil, errors.New("production gRPC requires CA and client certificate/key files")
	}
	caPEM, err := os.ReadFile(caPath)
	if err != nil {
		return nil, errors.New("failed to read gRPC CA certificate")
	}
	roots := x509.NewCertPool()
	if !roots.AppendCertsFromPEM(caPEM) {
		return nil, errors.New("gRPC CA certificate is invalid")
	}
	cert, err := tls.LoadX509KeyPair(certPath, keyPath)
	if err != nil {
		return nil, errors.New("failed to load gRPC client certificate")
	}
	return credentials.NewTLS(&tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots, Certificates: []tls.Certificate{cert}}), nil
}
