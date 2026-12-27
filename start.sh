#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"
ENV_FILE="$ROOT_DIR/.env"

CALLER_DATABASE_URL="${DATABASE_URL:-}"
CALLER_GEMINI_API_KEY="${GEMINI_API_KEY:-}"
CALLER_OPENWEATHER_API_KEY="${OPENWEATHER_API_KEY:-}"

lsof -ti:3001,5173 | xargs kill -9 2>/dev/null || true

set_env_var() {
  local key="$1"
  local val="$2"
  node -e '
    const fs = require("fs");
    const [path, key, val] = process.argv.slice(1);
    const lines = fs.readFileSync(path, "utf-8").split(/\r?\n/);
    let found = false;
    const out = lines.map((line) => {
      if (line.startsWith(key + "=")) { found = true; return key + "=" + val; }
      return line;
    });
    if (!found) out.push(key + "=" + val);
    fs.writeFileSync(path, out.join("\n").replace(/\n+$/, "\n"));
  ' "$ENV_FILE" "$key" "$val"
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Creating .env with generated JWT_SECRET and CONFIRMATION_HMAC_SECRET..."
  JWT_VAL="$(openssl rand -hex 32)"
  HMAC_VAL="$(openssl rand -hex 32)"
  DB_VAL="${CALLER_DATABASE_URL:-postgresql://localhost:5432/twiggy_genie}"
  cat > "$ENV_FILE" <<EOF
NODE_ENV=development
PORT=3001
DATABASE_URL=${DB_VAL}
JWT_SECRET=${JWT_VAL}
CONFIRMATION_HMAC_SECRET=${HMAC_VAL}
JWT_EXPIRES_IN_SECONDS=604800
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173
MCP_ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:3001,http://127.0.0.1:3001
CONFIRMATION_TTL_SECONDS=300
RECONFIRM_THRESHOLD_INR=2000
SSE_STEP_INTERVAL_MS=10000
DATA_DIR=./data
GEMINI_API_KEY=${CALLER_GEMINI_API_KEY}
GEMINI_MODEL=gemini-3.5-flash-lite
ENABLE_LIVE_WEATHER=true
OPENWEATHER_API_KEY=${CALLER_OPENWEATHER_API_KEY}
VITE_API_BASE=http://127.0.0.1:3001
EOF
else
  [[ -n "$CALLER_DATABASE_URL" ]] && set_env_var "DATABASE_URL" "$CALLER_DATABASE_URL"
  [[ -n "$CALLER_GEMINI_API_KEY" ]] && set_env_var "GEMINI_API_KEY" "$CALLER_GEMINI_API_KEY"
  [[ -n "$CALLER_OPENWEATHER_API_KEY" ]] && set_env_var "OPENWEATHER_API_KEY" "$CALLER_OPENWEATHER_API_KEY"
fi

if [[ ! -d "$BACKEND_DIR/node_modules" ]]; then
  echo "Installing backend dependencies..."
  (cd "$BACKEND_DIR" && if [ -d "node_modules/@google/genai" ]; then
  if node -e "const v=require('./node_modules/@google/genai/package.json').version; process.exit(v.startsWith('0.') ? 0 : 1)" 2>/dev/null; then
    echo "Upgrading @google/genai SDK for Gemini 3.x thought_signature support..."
    rm -rf node_modules/@google/genai
  fi
fi
npm install)
fi

if [[ ! -d "$FRONTEND_DIR/node_modules" ]]; then
  echo "Installing frontend dependencies..."
  (cd "$FRONTEND_DIR" && npm install)
fi


# Auto-upgrade deprecated gemini-2.5-flash in existing .env
  sed -i.bak -E "s/SSE_STEP_INTERVAL_MS=(2500|15000)/SSE_STEP_INTERVAL_MS=10000/g" .env 2>/dev/null || true
if [ -f .env ] && grep -q "gemini-2.5-flash" .env; then
  sed -i.bak "s/gemini-2.5-flash/gemini-3.5-flash-lite/g" .env && rm -f .env.bak
fi
set -a
source "$ENV_FILE"
set +a

if command -v psql >/dev/null 2>&1; then
  if psql "$DATABASE_URL" -c "SELECT 1;" >/dev/null 2>&1; then
    echo "Applying database schema..."
    psql "$DATABASE_URL" -f "$BACKEND_DIR/db/schema.sql" >/dev/null
    if [[ -d "$ROOT_DIR/data" ]]; then
      echo "Seeding database..."
      (cd "$BACKEND_DIR" && npm run seed)
    fi
  else
    echo "Warning: Could not connect to PostgreSQL at $DATABASE_URL. Make sure Postgres is running and database exists."
  fi
fi

cleanup() {
  echo "Stopping Twiggy Genie..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "Starting Node backend on http://127.0.0.1:3001 (MCP at /mcp)..."
(cd "$BACKEND_DIR" && npm run dev) &
BACKEND_PID=$!

echo "Starting frontend on http://localhost:5173..."
(cd "$FRONTEND_DIR" && VITE_API_BASE="http://127.0.0.1:3001" npm run dev -- --port 5173) &
FRONTEND_PID=$!

echo "Twiggy Genie (Node.js) is running!"
echo "  Frontend: http://localhost:5173"
echo "  Backend:  http://127.0.0.1:3001"
echo "  MCP:      http://127.0.0.1:3001/mcp"
wait
