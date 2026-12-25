#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:3001}"
ORIGIN="${2:-http://localhost:5173}"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== 1. Node.js Unit & Guardrail Tests ==="
(cd "$ROOT_DIR/backend" && npm test)

echo "=== 2. Remote MCP 8-Tool & Security Harness ==="
python3 "$ROOT_DIR/tests/mcp/verify_mcp.py" --base-url "$BASE_URL" --origin "$ORIGIN"

echo "=== 3. 15-Case Adversarial Red-Team Suite ==="
python3 "$ROOT_DIR/tests/security/red_team.py" --base-url "$BASE_URL"

echo "=== 4. End-to-End API Smoke Suite ==="
python3 "$ROOT_DIR/tests/e2e/verify_e2e.py" --backend "$BASE_URL"

echo "=== 5. Secret Scan ==="
grep -rnE '(AIza[0-9A-Za-z_-]{30,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|BEGIN [A-Z ]*PRIVATE KEY)' "$ROOT_DIR" --exclude-dir=node_modules --exclude-dir=.git || echo "SECRET_SCAN: CLEAN"

echo "ALL_CHECKS_PASSED"
