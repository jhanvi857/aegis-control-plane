#!/usr/bin/env bash
set -euo pipefail

# Lightweight self-hosted Aegis demo (no ShopKart or paid cloud resources).
# Usage:
#   export AEGIS_ADMIN_EMAIL=admin@aegis.local
#   export AEGIS_ADMIN_PASSWORD='StrongDemoPassword#2026'
#   ./scripts/demo.sh

GATEWAY_URL="${AEGIS_GATEWAY_URL:-http://127.0.0.1:8080}"
EMAIL="${AEGIS_ADMIN_EMAIL:-admin@aegis.local}"
PASSWORD="${AEGIS_ADMIN_PASSWORD:-StrongDemoPassword#2026}"

echo "[1/5] Checking Aegis API Gateway health at ${GATEWAY_URL}..."
curl -sf "${GATEWAY_URL}/health" >/dev/null

echo "[2/5] Signing up / logging in..."
curl -s -X POST "${GATEWAY_URL}/api/auth/signup" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Demo Admin\",\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}" >/dev/null || true

TOKEN=$(curl -sf -X POST "${GATEWAY_URL}/api/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"${EMAIL}\",\"password\":\"${PASSWORD}\"}" | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

echo "[3/5] Registering demo application & service..."
curl -sf -X POST "${GATEWAY_URL}/api/apps" \
  -H "Authorization: Bearer ${TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"name":"demo-app","services":[{"id":"demo-api","name":"demo-api","mode":"execute","allowedActions":["RESTART"]}]}' >/dev/null || true

echo "[4/5] Querying current prediction & incidents..."
curl -sf "${GATEWAY_URL}/api/predict" -H "Authorization: Bearer ${TOKEN}" | head -c 300; echo ""
curl -sf "${GATEWAY_URL}/api/incidents" -H "Authorization: Bearer ${TOKEN}" | head -c 300; echo ""

echo "[5/5] Demo complete. Export OTLP metrics/traces to ${GATEWAY_URL}/v1/metrics and ${GATEWAY_URL}/v1/traces."
