package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
	"unicode"
)

type Config struct {
	ServerPort           string
	Environment          string // development, staging, production
	DatabaseURL          string
	RedisURL             string
	PythonGRPCAddr       string
	ChaosEngineURL       string
	RecoveryEngineURL    string
	TLSEnabled           bool
	TLSCertFile          string
	TLSKeyFile           string
	CORSAllowedOrigins   []string
	ShutdownTimeout      time.Duration
	LogLevel             string
	DemoMode             bool
	AutonomousRecovery   bool
	ChaosEnabled         bool
	AllowProductionChaos bool
	MetricsEnabled       bool
	OTLPHTTPPort         string
	OTLPGRPCPort         string
	IngestToken          string
	PrometheusURL        string
	ScrapeTargets        []string
	ScrapeFileSD         string
	BootstrapAdminEmail  string
	BootstrapAdminPass   string
	DBPath               string
	UseKafka             bool
	PublicURL            string
}

func LoadConfig() (*Config, error) {
	port := getEnv("PORT", getEnv("API_GATEWAY_PORT", "8000"))
	env := strings.ToLower(getEnv("AEGIS_ENV", "development"))
	logLevel := strings.ToLower(getEnv("AEGIS_LOG_LEVEL", "info"))

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		host := getEnv("POSTGRES_HOST", "")
		if host != "" {
			pgPort := getEnv("POSTGRES_PORT", "5432")
			user := getEnv("POSTGRES_USER", "aegis")
			pass := os.Getenv("POSTGRES_PASSWORD")
			db := getEnv("POSTGRES_DB", "aegis_db")
			sslmode := getEnv("POSTGRES_SSLMODE", "disable")
			if pass != "" {
				parsedPort, parseErr := strconv.Atoi(pgPort)
				if parseErr != nil || parsedPort < 1 || parsedPort > 65535 {
					return nil, fmt.Errorf("invalid POSTGRES_PORT")
				}
				dbURL = (&url.URL{Scheme: "postgres", User: url.UserPassword(user, pass), Host: net.JoinHostPort(host, pgPort), Path: "/" + db, RawQuery: url.Values{"sslmode": []string{sslmode}}.Encode()}).String()
			}
		}
	}

	redisURL := getEnv("REDIS_URL", "redis://localhost:6379/0")
	pythonGRPC := getEnv("PYTHON_GRPC_ADDR", "localhost:50051")
	chaosURL := getEnv("CHAOS_ENGINE_URL", "http://localhost:8091")
	recoveryURL := getEnv("RECOVERY_ENGINE_URL", "http://localhost:8092")

	tlsEnabled := parseBool(getEnv("AEGIS_TLS_ENABLED", "false"))
	tlsCert := getEnv("AEGIS_TLS_CERT_FILE", "")
	tlsKey := getEnv("AEGIS_TLS_KEY_FILE", "")

	corsRaw := getEnv("AEGIS_CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:3000,http://127.0.0.1:5173")
	var corsOrigins []string
	for _, o := range strings.Split(corsRaw, ",") {
		trimmed := strings.TrimSpace(o)
		if trimmed != "" {
			corsOrigins = append(corsOrigins, trimmed)
		}
	}

	shutdownSec := parseInt(getEnv("AEGIS_SHUTDOWN_TIMEOUT_SEC", "15"), 15)
	shutdownTimeout := time.Duration(shutdownSec) * time.Second

	demoMode := parseBool(getEnv("DEMO_MODE", "false")) || parseBool(getEnv("AEGIS_DEMO_MODE", "false"))
	autoRecovery := false
	if val := os.Getenv("AEGIS_AUTONOMOUS_RECOVERY"); val != "" {
		autoRecovery = parseBool(val)
	}

	metricsEnabled := true
	if val := os.Getenv("AEGIS_METRICS_ENABLED"); val != "" {
		metricsEnabled = parseBool(val)
	}

	scrapeTargets := make([]string, 0)
	for _, target := range strings.Split(os.Getenv("AEGIS_SCRAPE_TARGETS"), ",") {
		if target = strings.TrimSpace(target); target != "" {
			scrapeTargets = append(scrapeTargets, target)
		}
	}

	chaosDefault := "true"
	if env == "production" {
		chaosDefault = "false"
	}
	chaosEnabled := parseBool(getEnv("CHAOS_ENABLED", chaosDefault))
	allowProdChaos := parseBool(getEnv("CHAOS_ALLOW_PRODUCTION", "false"))

	adminEmail := getEnv("AEGIS_BOOTSTRAP_ADMIN_EMAIL", "admin@aegis.local")
	adminPass := os.Getenv("AEGIS_BOOTSTRAP_ADMIN_PASSWORD")
	if adminPass == "" && env == "production" {
		return nil, fmt.Errorf("AEGIS_BOOTSTRAP_ADMIN_PASSWORD environment variable is required in production")
	}

	cfg := &Config{
		ServerPort:           port,
		Environment:          env,
		DatabaseURL:          dbURL,
		RedisURL:             redisURL,
		PythonGRPCAddr:       pythonGRPC,
		ChaosEngineURL:       chaosURL,
		RecoveryEngineURL:    recoveryURL,
		TLSEnabled:           tlsEnabled,
		TLSCertFile:          tlsCert,
		TLSKeyFile:           tlsKey,
		CORSAllowedOrigins:   corsOrigins,
		ShutdownTimeout:      shutdownTimeout,
		LogLevel:             logLevel,
		DemoMode:             demoMode,
		AutonomousRecovery:   autoRecovery,
		ChaosEnabled:         chaosEnabled,
		AllowProductionChaos: allowProdChaos,
		MetricsEnabled:       metricsEnabled,
		OTLPHTTPPort:         getEnv("AEGIS_OTLP_HTTP_PORT", "4318"),
		OTLPGRPCPort:         getEnv("AEGIS_OTLP_GRPC_PORT", ""),
		IngestToken:          os.Getenv("AEGIS_INGEST_TOKEN"),
		PrometheusURL:        getEnv("AEGIS_PROM_URL", ""),
		ScrapeTargets:        scrapeTargets,
		ScrapeFileSD:         getEnv("AEGIS_SCRAPE_FILE_SD", ""),
		BootstrapAdminEmail:  adminEmail,
		BootstrapAdminPass:   adminPass,
		DBPath:               getEnv("DB_PATH", ""),
		UseKafka:             parseBool(getEnv("USE_KAFKA", "false")),
		PublicURL:            getEnv("AEGIS_PUBLIC_URL", ""),
	}

	if err := cfg.Validate(); err != nil {
		return nil, err
	}

	return cfg, nil
}

// ValidatePasswordComplexity validates password length and character composition
func ValidatePasswordComplexity(pass string) error {
	if len(pass) < 12 {
		return fmt.Errorf("password must be at least 12 characters long")
	}
	var hasUpper, hasLower, hasDigit, hasSpecial bool
	for _, ch := range pass {
		switch {
		case unicode.IsUpper(ch):
			hasUpper = true
		case unicode.IsLower(ch):
			hasLower = true
		case unicode.IsDigit(ch):
			hasDigit = true
		case unicode.IsPunct(ch) || unicode.IsSymbol(ch) || strings.ContainsRune("!@#$%^&*()-_=+[]{}|;:,.<>?/~`", ch):
			hasSpecial = true
		}
	}
	if !hasUpper || !hasLower || !hasDigit || !hasSpecial {
		return fmt.Errorf("password must contain at least one uppercase letter, one lowercase letter, one digit, and one special character")
	}
	return nil
}

func (c *Config) Validate() error {
	if c.BootstrapAdminPass != "" {
		if err := ValidatePasswordComplexity(c.BootstrapAdminPass); err != nil {
			return fmt.Errorf("invalid AEGIS_BOOTSTRAP_ADMIN_PASSWORD: %w", err)
		}
	}

	if c.Environment == "production" {
		if parseBool(os.Getenv("AEGIS_ALLOW_INTERNAL_METRICS")) {
			return fmt.Errorf("AEGIS_ALLOW_INTERNAL_METRICS is development-only; use exact AEGIS_INTERNAL_HOST_ALLOWLIST entries")
		}
		trustedProxyTLS := parseBool(os.Getenv("AEGIS_TRUSTED_PROXY_TLS_TERMINATION"))
		if c.TLSEnabled && (c.TLSCertFile == "" || c.TLSKeyFile == "") {
			return fmt.Errorf("AEGIS_TLS_ENABLED requires AEGIS_TLS_CERT_FILE and AEGIS_TLS_KEY_FILE")
		}
		if !c.TLSEnabled && !trustedProxyTLS {
			return fmt.Errorf("production mode requires gateway TLS or explicit AEGIS_TRUSTED_PROXY_TLS_TERMINATION=true")
		}
		for _, name := range []string{"AEGIS_ACTION_SIGNING_SECRET", "AEGIS_ENCRYPTION_KEY", "AEGIS_INGEST_TOKEN", "AEGIS_RECOVERY_TOKEN", "AEGIS_CHAOS_TOKEN", "AEGIS_AUDIT_SIGNING_SECRET"} {
			if len(os.Getenv(name)) < 32 {
				return fmt.Errorf("production mode requires %s to contain at least 32 characters", name)
			}
		}
		for _, name := range []string{"AEGIS_GRPC_CA_FILE", "AEGIS_GRPC_CLIENT_CERT_FILE", "AEGIS_GRPC_CLIENT_KEY_FILE"} {
			if strings.TrimSpace(os.Getenv(name)) == "" {
				return fmt.Errorf("production mode requires %s for mutual TLS to internal gRPC", name)
			}
		}
		for _, name := range []string{"AEGIS_INTERNAL_CA_FILE", "AEGIS_INTERNAL_CLIENT_CERT_FILE", "AEGIS_INTERNAL_CLIENT_KEY_FILE"} {
			if strings.TrimSpace(os.Getenv(name)) == "" {
				return fmt.Errorf("production mode requires %s for mutual TLS to internal HTTP services", name)
			}
		}
		if !strings.HasPrefix(strings.ToLower(strings.TrimSpace(c.RecoveryEngineURL)), "https://") {
			return fmt.Errorf("production RECOVERY_ENGINE_URL must use HTTPS")
		}
		if c.ChaosEnabled && !strings.HasPrefix(strings.ToLower(strings.TrimSpace(c.ChaosEngineURL)), "https://") {
			return fmt.Errorf("production CHAOS_ENGINE_URL must use HTTPS when chaos is enabled")
		}

		for _, o := range c.CORSAllowedOrigins {
			if o == "*" {
				return fmt.Errorf("production environment strictly forbids wildcard '*' in AEGIS_CORS_ALLOWED_ORIGINS")
			}
			if _, err := url.ParseRequestURI(o); err != nil {
				return fmt.Errorf("invalid CORS origin in production '%s': %w", o, err)
			}
		}

		if c.BootstrapAdminPass == "" {
			return fmt.Errorf("production mode requires AEGIS_BOOTSTRAP_ADMIN_PASSWORD to be set")
		}

		if c.DatabaseURL == "" {
			return fmt.Errorf("production mode strictly requires explicit DATABASE_URL or POSTGRES_PASSWORD; default credentials are forbidden")
		}
		dbURL, err := url.Parse(c.DatabaseURL)
		if err != nil || dbURL.Query().Get("sslmode") != "verify-full" {
			return fmt.Errorf("production DATABASE_URL must use sslmode=verify-full")
		}
		if strings.Contains(c.DatabaseURL, "insecure_default_pass") || strings.Contains(c.DatabaseURL, ":password@") || strings.Contains(c.DatabaseURL, "://aegis:@") {
			return fmt.Errorf("production mode strictly forbids using insecure or default database credentials")
		}

		if c.ChaosEnabled && !c.AllowProductionChaos {
			return fmt.Errorf("chaos injection is disabled in production by default. Set CHAOS_ALLOW_PRODUCTION=true if authorized for live disaster testing")
		}
	}

	return nil
}

func (c *Config) IsOriginAllowed(origin string) bool {
	if origin == "" {
		return false
	}
	for _, allowed := range c.CORSAllowedOrigins {
		if allowed == "*" || strings.EqualFold(allowed, origin) {
			return true
		}
	}
	return false
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

func parseBool(val string) bool {
	return strings.EqualFold(val, "true") || val == "1" || strings.EqualFold(val, "yes")
}

func parseInt(val string, fallback int) int {
	if i, err := strconv.Atoi(val); err == nil {
		return i
	}
	return fallback
}
