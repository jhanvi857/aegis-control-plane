package safehttp

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

var blocked = []*net.IPNet{
	mustCIDR("0.0.0.0/8"), mustCIDR("10.0.0.0/8"), mustCIDR("100.64.0.0/10"),
	mustCIDR("127.0.0.0/8"), mustCIDR("169.254.0.0/16"), mustCIDR("172.16.0.0/12"),
	mustCIDR("192.0.0.0/24"), mustCIDR("192.168.0.0/16"), mustCIDR("198.18.0.0/15"),
	mustCIDR("224.0.0.0/4"), mustCIDR("240.0.0.0/4"),
	mustCIDR("::/128"), mustCIDR("::1/128"), mustCIDR("::ffff:0:0/96"),
	mustCIDR("fc00::/7"), mustCIDR("fe80::/10"), mustCIDR("ff00::/8"),
}

func mustCIDR(raw string) *net.IPNet {
	_, block, err := net.ParseCIDR(raw)
	if err != nil {
		panic(err)
	}
	return block
}

func internalAllowed(host string) bool {
	if strings.EqualFold(strings.TrimSpace(getenv("AEGIS_ALLOW_INTERNAL_METRICS")), "true") {
		return true
	}
	for _, allowed := range strings.Split(getenv("AEGIS_INTERNAL_HOST_ALLOWLIST"), ",") {
		if strings.EqualFold(strings.TrimSpace(allowed), host) && host != "" {
			return true
		}
	}
	return false
}

var getenv = os.Getenv

func blockedIP(ip net.IP) bool {
	if ip == nil || ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return true
	}
	for _, block := range blocked {
		if block.Contains(ip) {
			return true
		}
	}
	return false
}

func resolveSafe(ctx context.Context, host string) ([]net.IP, error) {
	if internalAllowed(host) {
		return nil, nil
	}
	if strings.EqualFold(host, "localhost") || strings.HasSuffix(strings.ToLower(host), ".localhost") || strings.HasSuffix(strings.ToLower(host), ".local") || strings.HasSuffix(strings.ToLower(host), ".internal") || strings.EqualFold(host, "metadata.google.internal") {
		return nil, errors.New("private destination is blocked")
	}
	if ip := net.ParseIP(host); ip != nil {
		if blockedIP(ip) {
			return nil, errors.New("private destination is blocked")
		}
		return []net.IP{ip}, nil
	}
	ips, err := net.DefaultResolver.LookupIP(ctx, "ip", host)
	if err != nil || len(ips) == 0 {
		return nil, errors.New("destination DNS resolution failed")
	}
	for _, ip := range ips {
		if blockedIP(ip) {
			return nil, errors.New("private destination is blocked")
		}
	}
	return ips, nil
}

func ValidateURL(raw string) error {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Hostname() == "" || u.User != nil {
		return errors.New("invalid or unsupported destination URL")
	}
	_, err = resolveSafe(context.Background(), u.Hostname())
	return err
}

func NewClient(timeout time.Duration) *http.Client {
	if timeout <= 0 {
		timeout = 5 * time.Second
	}
	dialer := &net.Dialer{Timeout: timeout, KeepAlive: 30 * time.Second}
	transport := &http.Transport{Proxy: nil, ForceAttemptHTTP2: true, TLSHandshakeTimeout: timeout, ResponseHeaderTimeout: timeout}
	transport.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(address)
		if err != nil {
			return nil, err
		}
		ips, err := resolveSafe(ctx, host)
		if err != nil {
			return nil, err
		}
		if len(ips) == 0 {
			return dialer.DialContext(ctx, network, address)
		}
		var lastErr error
		for _, ip := range ips {
			conn, dialErr := dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), port))
			if dialErr == nil {
				return conn, nil
			}
			lastErr = dialErr
		}
		return nil, lastErr
	}
	return &http.Client{Timeout: timeout, Transport: transport, CheckRedirect: func(req *http.Request, via []*http.Request) error {
		if len(via) >= 5 {
			return errors.New("stopped after 5 redirects")
		}
		return ValidateURL(req.URL.String())
	}}
}
