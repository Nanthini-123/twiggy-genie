# Production Deploy & Uptime Checklist (Live Through 31 Jan 2027)

## 1. PostgreSQL — Neon (Free Tier)
1. Create a Neon project (`aws-ap-south-1` Mumbai recommended for IST latency).
2. Copy the pooled connection string and convert prefix to `postgresql+asyncpg://...` (remove `sslmode=require` if using `?ssl=require` for `asyncpg`).
3. Apply schema & idempotent seed from your Mac:
   ```bash
   psql "$PLAIN_PG_URL" -f backend/db/schema.sql
   DATABASE_URL="$ASYNC_PG_URL" python -m db.seed
   DATABASE_URL="$ASYNC_PG_URL" python -m db.seed
   ```
   Verify: `120` restaurants, `3000` dishes, `9` closed, `8` injections flagged.

## 2. Backend + `/mcp` — Render (Free Web Service)
1. Connect GitHub repo `Nanthini-123/twiggy-genie`, **Root Directory:** `backend`.
2. **Build Command:** `pip install -r requirements.txt`
3. **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
4. **Environment Variables:**
   - `DATABASE_URL` = Neon `postgresql+asyncpg://...` URL
   - `CONFIRMATION_SECRET` = output of `openssl rand -hex 32`
   - `APP_ENV` = `production`
   - `CORS_ORIGINS` = `https://<your-vercel-app>.vercel.app`
   - `MCP_ALLOWED_ORIGINS` = `https://<your-vercel-app>.vercel.app`
   - `CONFIRMATION_TTL_SECONDS` = `300`
   - `RECONFIRM_THRESHOLD_INR` = `2000`
   - `GEMINI_API_KEY` = your Gemini API key (optional; deterministic fallback works if blank)
5. **Unbuffered SSE:** Already set in response headers (`Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no`).
6. **Health Check Path:** `/health`.

## 3. Frontend — Vercel (Hobby Free Tier)
1. Import GitHub repo `Nanthini-123/twiggy-genie`, **Root Directory:** `frontend`.
2. **Framework Preset:** Vite (`npm run build`, output `dist`).
3. **Environment Variable:** `VITE_API_BASE` = `https://<your-render-service>.onrender.com`.
4. `frontend/vercel.json` is already included to rewrite `/group/:shareCode` to `/index.html`.
5. Redeploy once after setting `VITE_API_BASE`, then copy the live Vercel URL back into Render's `CORS_ORIGINS` and `MCP_ALLOWED_ORIGINS`.

## 4. Keep-Alive Through 31 Jan 2027
- Render free tier spins down after ~15 min idle; configure a free uptime monitor (e.g., UptimeRobot) pinging `https://<your-render-service>.onrender.com/health` every 14 minutes so cold starts don't hit evaluators.

## 5. Live Incognito Smoke Test Commands
```bash
API="https://<your-render-service>.onrender.com"
WEB="https://<your-vercel-app>.vercel.app"

curl -s "$API/health"

TOKEN=$(curl -s -X POST "$API/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":450}' \
  | python3 -c "import sys,json; print(json.load(sys.stdin)['token'])")

curl -i -s -X POST "$API/mcp" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

curl -i -s -X POST "$API/mcp" \
  -H "Authorization: Bearer $TOKEN" -H "Origin: https://evil.example" \
  -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

curl -s -X POST "$API/mcp" \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | python3 -m json.tool
```

Then open `$WEB` in Chrome Incognito and verify zero console errors across chat, cart preview, SSE tracking, and `/group/:shareCode`.
