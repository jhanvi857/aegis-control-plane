package httpsecurity

import (
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strings"
	"time"
)

func Client(timeout time.Duration) (*http.Client, error) {
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	transport := &http.Transport{Proxy: nil, TLSHandshakeTimeout: timeout, ResponseHeaderTimeout: timeout}
	if strings.EqualFold(os.Getenv("AEGIS_ENV"), "production") {
		caPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_CA_FILE"))
		certPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_CLIENT_CERT_FILE"))
		keyPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_CLIENT_KEY_FILE"))
		if caPath == "" || certPath == "" || keyPath == "" {
			return nil, errors.New("production internal HTTP requires CA and client certificate/key files")
		}
		caPEM, err := os.ReadFile(caPath)
		if err != nil {
			return nil, errors.New("failed to read internal HTTP CA certificate")
		}
		roots := x509.NewCertPool()
		if !roots.AppendCertsFromPEM(caPEM) {
			return nil, errors.New("internal HTTP CA certificate is invalid")
		}
		cert, err := tls.LoadX509KeyPair(certPath, keyPath)
		if err != nil {
			return nil, errors.New("failed to load internal HTTP client certificate")
		}
		transport.TLSClientConfig = &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots, Certificates: []tls.Certificate{cert}}
	}
	return &http.Client{Timeout: timeout, Transport: transport, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}, nil
}

func ServerTLSConfig() (*tls.Config, error) {
	caPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_CA_FILE"))
	certPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_SERVER_CERT_FILE"))
	keyPath := strings.TrimSpace(os.Getenv("AEGIS_INTERNAL_SERVER_KEY_FILE"))
	if caPath == "" || certPath == "" || keyPath == "" {
		return nil, errors.New("production internal HTTP requires CA and server certificate/key files")
	}
	caPEM, err := os.ReadFile(caPath)
	if err != nil {
		return nil, errors.New("failed to read internal HTTP CA certificate")
	}
	clients := x509.NewCertPool()
	if !clients.AppendCertsFromPEM(caPEM) {
		return nil, errors.New("internal HTTP CA certificate is invalid")
	}
	cert, err := tls.LoadX509KeyPair(certPath, keyPath)
	if err != nil {
		return nil, errors.New("failed to load internal HTTP server certificate")
	}
	if len(cert.Certificate) == 0 {
		return nil, fmt.Errorf("internal HTTP server certificate is empty")
	}
	return &tls.Config{MinVersion: tls.VersionTLS12, ClientAuth: tls.RequireAndVerifyClientCert, ClientCAs: clients, Certificates: []tls.Certificate{cert}}, nil
}
