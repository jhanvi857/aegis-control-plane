package routes

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/aegis/go-services/api-gateway/config"
	"github.com/aegis/go-services/api-gateway/storage"
)

func TestOTLPAuthRequiresTokenInProdAndAcceptsIngestAPIKey(t *testing.T) {
	origCfg := GetConfig()
	defer SetConfig(origCfg)

	store := storage.NewMemoryStore()
	SetAuthStore(store)

	rawKey := "aegis_ingest_test_key"
	_ = store.CreateAPIKey(context.Background(), &storage.APIKey{
		ID:      "key-ingest-1",
		Name:    "OTLP Ingest",
		KeyHash: storage.HashSessionToken(rawKey),
		Scopes:  "ingest",
		Role:    storage.RoleOperator,
		AppID:   "app-1",
	})

	SetConfig(&config.Config{Environment: "production", IngestToken: ""})
	called := false
	h := OTLPAuthMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))

	// 1. Unauthenticated in production with empty IngestToken must be rejected (401)
	req := httptest.NewRequest(http.MethodPost, "/v1/metrics", nil)
	rr := httptest.NewRecorder()
	h.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnauthorized || called {
		t.Fatalf("expected 401 in production without token, got %d (called=%v)", rr.Code, called)
	}

	// 2. Valid X-API-Key with ingest scope is accepted
	req2 := httptest.NewRequest(http.MethodPost, "/v1/metrics", nil)
	req2.Header.Set("X-API-Key", rawKey)
	rr2 := httptest.NewRecorder()
	h.ServeHTTP(rr2, req2)
	if rr2.Code != http.StatusOK || !called {
		t.Fatalf("expected 200 with valid ingest X-API-Key, got %d", rr2.Code)
	}
}

func TestPublicSignupDisabledInProductionUnlessEnabled(t *testing.T) {
	origCfg := GetConfig()
	defer SetConfig(origCfg)
	SetAuthStore(storage.NewMemoryStore())
	SetConfig(&config.Config{Environment: "production"})

	body := bytes.NewBufferString(`{"name":"Test User","email":"test@example.com","password":"Str0ng!Password123"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/auth/signup", body)
	rr := httptest.NewRecorder()
	SignupHandler(rr, req)
	if rr.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for public signup in production, got %d: %s", rr.Code, rr.Body.String())
	}

	t.Setenv("AEGIS_ALLOW_PUBLIC_SIGNUP", "true")
	body2 := bytes.NewBufferString(`{"name":"Test User","email":"test@example.com","password":"Str0ng!Password123"}`)
	req2 := httptest.NewRequest(http.MethodPost, "/api/auth/signup", body2)
	rr2 := httptest.NewRecorder()
	SignupHandler(rr2, req2)
	if rr2.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created when AEGIS_ALLOW_PUBLIC_SIGNUP=true, got %d: %s", rr2.Code, rr2.Body.String())
	}
}
