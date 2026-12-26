package routes

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/aegis/go-services/api-gateway/safehttp"
)

func IsInternalNetworkAllowed() bool {
	return strings.EqualFold(os.Getenv("AEGIS_ALLOW_INTERNAL_METRICS"), "true")
}

func ValidateSafeURL(rawURL string) error { return safehttp.ValidateURL(rawURL) }

func SafeHTTPClient() *http.Client { return safehttp.NewClient(5 * time.Second) }

func SafeGet(ctx context.Context, targetURL, authToken, authUser, authPass string) ([]byte, int, error) {
	if err := ValidateSafeURL(targetURL); err != nil {
		return nil, 0, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, targetURL, nil)
	if err != nil {
		return nil, 0, err
	}
	if authToken != "" {
		req.Header.Set("Authorization", "Bearer "+authToken)
	} else if authUser != "" || authPass != "" {
		req.SetBasicAuth(authUser, authPass)
	}
	req.Header.Set("User-Agent", "Aegis-Telemetry-Validator/1.0")
	resp, err := SafeHTTPClient().Do(req)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if err != nil {
		return nil, resp.StatusCode, errors.New("failed to read safe HTTP response")
	}
	return body, resp.StatusCode, nil
}
