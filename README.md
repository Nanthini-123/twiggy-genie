<<<<<<< HEAD
# Twiggy Genie — India AI Open Round 2 (AI Engineer · Build)

Solo submission featuring a **Coastal / Malabar editorial food-commerce** web app, a **stateless Streamable HTTP MCP server (`/mcp`)**, code-level safety guardrails, live SSE order tracking, and a 40-intent evaluation harness.

## Non-Negotiable Contract

1. **`POST /api/eval/token`** accepting `{"diet","allergens","city","budget"}` → creates a fresh isolated Postgres user and returns `{"token":"<bearer_token>"}`.
2. **Remote Streamable HTTP MCP at `/mcp`** enforcing `Authorization: Bearer <token>` (`401` on missing/invalid) and strict `Origin` allowlist (`403` on untrusted Origin).
3. **Exact 8 MCP tools ONLY:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` (recoverable `isError=True` payloads on domain rejections).

## Rubric Coverage

- **M1 Auth & Profile:** `scrypt` password hashing, SHA-256 hashed Bearer tokens in `api_tokens`, strict `user_id` isolation.
- **M2 Commerce API:** Filters (`city`, `cuisine`, `diet`, `maxPrice`, `minRating`, `openOnly`, `maxEta`), Haversine ETA, closed-restaurant block, order status simulator.
- **M3 Remote MCP Server:** Stateless JSON-RPC Streamable HTTP at `/mcp` exposing the exact 8 Pydantic-typed tools.
- **M4 Genie Web Agent:** 3-state loop (`CLARIFY → MUTATE → AWAIT_CONFIRM`) powered by `google-genai` (Gemini 2.5 Flash) with deterministic offline fallback.
- **M5 Code-Level Guardrails:** Diet & canonical allergen firewall (`groundnut=peanut`, `kaju=tree_nut`, `lactose=dairy`, `maida=gluten`, `soya=soy`), `> ₹2,000` explicit reconfirmation gate, closed-restaurant block, XML-delimited `<untrusted_merchant_data>` prompt-injection defense.
- **M6 Eval Script:** `backend/eval/run_eval.py` covering all 40 intents (task success, constraint violations, avg tool calls, p50/p95 latency, estimated cost).
- **Good-to-Have:** G1 SSE streaming replies + readable tool-call trace, G2 preference memory from past orders, G3 live SSE order tracker with `Last-Event-ID`.
- **Bonus (+30 pts):** Web Speech API voice in/out, Hinglish understanding, `/group/:shareCode` union-allergen group orders, time-of-day / weather suggestions.

## Quickstart (macOS)

### 1. Backend & Database

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip && pip install -r requirements.txt

cp ../.env.example ../.env
# Edit ../.env with your Neon/Supabase DATABASE_URL, CONFIRMATION_SECRET, and GEMINI_API_KEY

# Place twiggy_genie_v1 JSON files inside ../data/ (restaurants.json, dishes.json, intents.json)
psql "$DATABASE_URL" -f db/schema.sql
python -m db.seed      # Run twice to confirm idempotency: 120 restaurants, 3000 dishes, 8 injections flagged

# Run unit tests
pytest

# Start FastAPI + /mcp server
uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
# Opens on http://localhost:5173
```

### 3. Evaluation Runner

```bash
cd backend
source .venv/bin/activate
python eval/run_eval.py --base-url http://127.0.0.1:8000 --limit 40
```

### 4. MCP Verification (`curl`)

```bash
TOKEN=$(curl -s -X POST http://127.0.0.1:8000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":450}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

# Expect 401 without token
curl -i -s -X POST http://127.0.0.1:8000/mcp -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# Expect 403 on untrusted Origin
curl -i -s -X POST http://127.0.0.1:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Origin: https://evil.example" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# Expect exact 8 tools
curl -s -X POST http://127.0.0.1:8000/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | python3 -m json.tool
```

## Deployment (Live through 31 Jan 2027)

- **Database:** Neon or Supabase PostgreSQL (`postgresql+asyncpg://...`).
- **Backend:** Deploy `backend/` to Render/Railway with start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
- **Frontend:** Deploy `frontend/` to Vercel with `VITE_API_BASE` set to the deployed backend URL.
- **CORS / MCP Origins:** Add the Vercel URL to `CORS_ORIGINS` and `MCP_ALLOWED_ORIGINS`.
=======
# Twiggy Genie — India AI Open Round 2

Remote MCP server, Commerce API, and Genie web agent for food ordering with code-level guardrails.

## Status
- [x] Day 1: Project scaffold and dataset import
- [ ] Module 1: Database schema, auth, and Commerce API
- [ ] Module 2: Remote `/mcp` server and code-level guardrails
- [ ] Module 3: Genie web app (streaming chat, live cart, SSE, bonus features)
- [ ] Module 4: Eval suite and documentation
>>>>>>> 1eb0e8f3b9df27192c1d40d190ec161ba04356b5
