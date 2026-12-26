package routes

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/aegis/go-services/api-gateway/storage"
)

type contextKey string

const CallerCtxKey = contextKey("callerContext")

// GetCaller extracts the CallerContext from the request
func GetCaller(r *http.Request) *storage.CallerContext {
	val := r.Context().Value(CallerCtxKey)
	if val == nil {
		return nil
	}
	caller, ok := val.(*storage.CallerContext)
	if !ok {
		return nil
	}
	return caller
}

// LogAudit logs an audit entry using the current request's caller context
func LogAudit(r *http.Request, action string, targetSvc string, risk string, approval string, payload string, result string, errMsg string) {
	store := GetAuthStore()
	if store == nil {
		return
	}
	caller := GetCaller(r)
	actorID := "anonymous"
	actorEmail := "unauthenticated"
	actorRole := "none"
	if caller != nil {
		actorID = caller.ActorID
		actorEmail = caller.Email
		actorRole = caller.Role
	}

	ip := r.RemoteAddr
	if host, _, err := net.SplitHostPort(r.RemoteAddr); err == nil {
		ip = host
	}

	entry := &storage.AuditLogEntry{
		ActorID:         actorID,
		ActorEmail:      actorEmail,
		ActorRole:       actorRole,
		Action:          action,
		TargetServiceID: targetSvc,
		RiskLevel:       risk,
		ApprovalStatus:  approval,
		Payload:         payload,
		ResultStatus:    result,
		ErrorMessage:    errMsg,
		IPAddress:       ip,
	}
	if err := store.AppendAuditLog(r.Context(), entry); err != nil {
		log.Printf("[audit] append failed for action %q", action)
	}
}

func RequestBodyLimitMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		limit := int64(2 << 20)
		if strings.HasPrefix(r.URL.Path, "/v1/") {
			limit = 32 << 20
		}
		if r.Body != nil {
			r.Body = http.MaxBytesReader(w, r.Body, limit)
		}
		next.ServeHTTP(w, r)
	})
}

func CSRFMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		unsafe := r.Method != http.MethodGet && r.Method != http.MethodHead && r.Method != http.MethodOptions
		_, cookieErr := r.Cookie(sessionCookieName)
		if unsafe && cookieErr == nil && strings.TrimSpace(r.Header.Get("Authorization")) == "" && strings.TrimSpace(r.Header.Get("X-API-Key")) == "" {
			cfg := GetConfig()
			if cfg == nil || !cfg.IsOriginAllowed(r.Header.Get("Origin")) {
				http.Error(w, `{"error":"request origin is not allowed"}`, http.StatusForbidden)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

var loginLimiter = struct {
	sync.Mutex
	attempts map[string][]time.Time
}{attempts: make(map[string][]time.Time)}

func allowLoginAttempt(remoteAddr string) bool {
	ip := remoteAddr
	if host, _, err := net.SplitHostPort(remoteAddr); err == nil {
		ip = host
	}
	now := time.Now()
	cutoff := now.Add(-time.Minute)
	loginLimiter.Lock()
	defer loginLimiter.Unlock()
	for key, stamps := range loginLimiter.attempts {
		kept := stamps[:0]
		for _, stamp := range stamps {
			if stamp.After(cutoff) {
				kept = append(kept, stamp)
			}
		}
		if len(kept) == 0 {
			delete(loginLimiter.attempts, key)
		} else {
			loginLimiter.attempts[key] = kept
		}
	}
	kept := loginLimiter.attempts[ip]
	if len(kept) >= 10 {
		return false
	}
	loginLimiter.attempts[ip] = append(kept, now)
	return true
}

// AuthMiddleware enforces authentication for all non-whitelisted routes
func AuthMiddleware(store storage.Store) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			path := r.URL.Path

			// Allow CORS OPTIONS requests
			if r.Method == http.MethodOptions {
				next.ServeHTTP(w, r)
				return
			}

			// Public endpoints whitelist
			if path == "/health" || path == "/healthz" || path == "/readyz" || path == "/v1/traces" || path == "/v1/metrics" || path == "/v1/logs" || path == "/api/auth/login" || path == "/api/auth/signup" {
				next.ServeHTTP(w, r)
				return
			}

			// Check for Machine API Key in X-API-Key or Bearer token
			apiKeyHeader := r.Header.Get("X-API-Key")
			authHeader := r.Header.Get("Authorization")
			token := ""

			if apiKeyHeader != "" {
				token = strings.TrimSpace(apiKeyHeader)
			} else if strings.HasPrefix(strings.ToLower(authHeader), "bearer ") {
				token = strings.TrimSpace(authHeader[7:])
			} else if authHeader == "" {
				if cookie, err := r.Cookie(sessionCookieName); err == nil {
					token = cookie.Value
				}
			}

			if token == "" {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "Unauthorized: missing Authorization header or API key"})
				return
			}

			// Machine API Key path
			if strings.HasPrefix(token, "aegis_ak_") || strings.HasPrefix(token, "aegis_app_") {
				h := sha256.Sum256([]byte(token))
				keyHash := hex.EncodeToString(h[:])
				apiKey, err := store.GetAPIKeyByHash(r.Context(), keyHash)
				if err != nil {
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusUnauthorized)
					_ = json.NewEncoder(w).Encode(map[string]string{"error": "Unauthorized: invalid, expired, or revoked API key"})
					return
				}

				caller := &storage.CallerContext{
					ActorID:   apiKey.ID,
					Email:     apiKey.Name,
					Role:      apiKey.Role,
					IsAPIKey:  true,
					APIKeyObj: apiKey,
				}
				ctx := context.WithValue(r.Context(), CallerCtxKey, caller)
				next.ServeHTTP(w, r.WithContext(ctx))
				return
			}

			// Bearer Session Token path
			session, user, err := store.GetSession(r.Context(), token)
			if err != nil || session == nil || user == nil {
				w.Header().Set("Content-Type", "application/json")
				w.WriteHeader(http.StatusUnauthorized)
				_ = json.NewEncoder(w).Encode(map[string]string{"error": "Unauthorized: invalid, expired, or revoked session token"})
				return
			}

			caller := &storage.CallerContext{
				ActorID:   user.ID,
				Email:     user.Email,
				Role:      user.Role,
				IsAPIKey:  false,
				APIKeyObj: nil,
			}
			ctx := context.WithValue(r.Context(), CallerCtxKey, caller)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// RequireRole ensures the caller has at least the minimum role level
func RequireRole(minRole string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		caller := GetCaller(r)
		if caller == nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": "Unauthorized: authentication required"})
			return
		}

		if !storage.HasMinRole(caller.Role, minRole) {
			LogAudit(r, "rbac.forbidden", "", "", "", "", "BLOCKED", fmt.Sprintf("Role '%s' cannot access route requiring '%s'", caller.Role, minRole))
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error":        fmt.Sprintf("Forbidden: role '%s' lacks required role '%s'", caller.Role, minRole),
				"currentRole":  caller.Role,
				"requiredRole": minRole,
			})
			return
		}

		next(w, r)
	}
}
