# Twiggy Genie — Order Food from Any AI Assistant over MCP

Full-stack AI food-ordering platform built with **Node.js (Express, ESM) + PostgreSQL + Remote Streamable HTTP `/mcp` + Gemini (`gemini-3.5-flash-lite`) + React / Vite / Tailwind CSS**.

Covers **all mandatory requirements (`M1–M6`)**, **all good-to-have features (`G1–G3`)**, and **all 4 bonus features** (Voice in/out with hands-free auto-interrupt, Hinglish, race-safe per-person Group Orders, and live Weather/Time picks).

---

## Verified Eval & Security Results (M6)

Executed live against PostgreSQL + Gemini + Remote Streamable HTTP `/mcp` on macOS:

| Metric | Verified Result |
| --- | --- |
| Total cases (intents + adversarial traps) | `55` (`40` + `15`) |
| Task success rate | **`100.0%`** (`55/55`) |
| Constraint violations | **`0` (`0.00%`)** |
| Avg tool calls per task | `2.24` |
| Latency avg / p95 | `1097ms` / `6386ms` |
| Estimated token cost | `$0.00300` (`₹0.25`) |

Full suite results (`./verify_all.sh` + `eval/run_eval.py`):
- **Node.js Unit & Guardrail Tests (`backend/test/policy.test.js`)**: **`22/22 passed`**
- **Remote MCP 8-Tool & Security Harness (`tests/mcp/verify_mcp.py`)**: **`8/8 passed`**
- **Adversarial Red-Team Suite (`tests/security/red_team.py`, `RT01–RT15`)**: **`15/15 passed`**
- **End-to-End API Smoke Suite (`tests/e2e/verify_e2e.py`)**: **`5/5 passed`**
- **Secret Scan**: **`CLEAN`**
- Raw logs saved in `eval/results.json`.

---

## Quick Start (Local)

```zsh
unzip -o twiggy-genie-node.zip
cd twiggy-genie-node
./start.sh
```

`start.sh` installs dependencies, applies `backend/db/schema.sql`, seeds the official dataset (`120` restaurants, `3,000` dishes, `40` intents), and starts:
- **Backend & Remote MCP**: `http://127.0.0.1:3001` (`POST /mcp`, `GET /health`)
- **Frontend (Genie Web App)**: `http://localhost:5173`

### Environment Variables (`.env.example`)
- `DATABASE_URL` — PostgreSQL URL (Neon, Supabase, Render Postgres, or local)
- `GEMINI_API_KEY` — Google Gemini API key (`GEMINI_MODEL=gemini-3.5-flash-lite`)
- `JWT_SECRET` — Auto-generated in `start.sh` / `render.yaml`
- `CONFIRMATION_HMAC_SECRET` — Auto-generated in `start.sh` / `render.yaml`
- `OPENWEATHER_API_KEY` — Optional; gracefully falls back to Open-Meteo / offline time-of-day picks
- `SSE_STEP_INTERVAL_MS` — `10000` (`40s` total live order progression)

---

## Deploy on Render (Single-Service Blueprint)

This repo includes `render.yaml`, which builds `frontend/dist` and serves the React SPA + `/api` + `/mcp` + `/health` from one Express process with automatic `RENDER_EXTERNAL_URL` CORS/MCP trust and remote Postgres SSL.

1. Connect the public GitHub repo on Render as a **Web Service** (`render.yaml` is detected automatically).
2. Add `DATABASE_URL`, `GEMINI_API_KEY`, and optionally `OPENWEATHER_API_KEY`.
3. Seed your production database **once**:
```zsh
DATABASE_URL="YOUR_PRODUCTION_DATABASE_URL" node backend/db/seed.js
```
4. Verify `https://<your-app>.onrender.com/health` returns `{"status":"ok"}`.

---

## Required Automated-Test Contract & Test Logins

### `POST /api/eval/token`
Creates a fresh isolated user with the requested profile and returns a Bearer token usable on both REST endpoints and `POST /mcp`:

```bash
curl -s -X POST https://<your-app>.onrender.com/api/eval/token   -H "Content-Type: application/json"   -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201`):
```json
{ "token": "<BEARER_TOKEN>", "user": { "id": "...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 } }
```

In the web app UI, you can also sign up with any email/password, use **Forgot password** / **Change password** / **Delete account**, or click **Continue as Guest**.

### Remote MCP Endpoint (`POST /mcp`)
- Transport: **Streamable HTTP** (`JSON-RPC 2.0`)
- Auth: `Authorization: Bearer <token>` (`401` missing/invalid)
- Security: `Origin` validated against `MCP_ALLOWED_ORIGINS` + `RENDER_EXTERNAL_URL` (`403` untrusted)
- Exposes **exact 8 typed tools** validated with `zod`:

| # | Tool | Behavior & Guardrails |
| --- | --- | --- |
| 1 | `search_restaurants` | Filters by city, cuisine, diet, price, rating, open status, Haversine ETA, and **dish names** (`dishes.name`); wraps merchant descriptions in `<untrusted_merchant_data>`. |
| 2 | `get_menu` | Annotates every dish with `safe_for_user` and `blocked_reason` (diet & allergen synonym check). |
| 3 | `add_to_cart` | Blocks closed venues (`409`), diet mismatches (`422`), and allergen conflicts (`422`). |
| 4 | `view_cart` | Returns items, `cart_version`, subtotal, and high-value threshold flag (`> ₹2,000`). |
| 5 | `preview_order` | Issues a 5-minute, single-use HMAC-SHA256 `confirmation_id` bound to `user_id`, `cart_version`, and item digest. |
| 6 | `place_order` | Atomically consumes `confirmation_id` via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING`; rejects missing/expired/reused/tampered IDs. |
| 7 | `track_order` | Returns live status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) and ETA. |
| 8 | `cancel_order` | Cancels an order while `PLACED` or `ACCEPTED`. |

#### Connect from MCP Inspector / Claude Desktop / Cursor
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-app>.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

---

## Feature Status Matrix

| ID | Feature | Status |
| --- | --- | --- |
| **M1** | Auth & Profile (signup/login, confirm password, eye toggles, forgot/reset/change password, delete account, per-user isolation) | Done |
| **M2** | Commerce API (filters, dish-name search, Haversine ETA, versioned carts, closed-restaurant blocking, 40s lifecycle simulator) | Done |
| **M3** | Remote Streamable HTTP `/mcp` with exact 8 typed Zod tools, Bearer auth, Origin guard, atomic `confirmation_id` | Done |
| **M4** | Genie Agent (multi-turn edits, clarifying questions, preview + explicit confirmation before ordering, stale confirmation guard) | Done |
| **M5** | Code-level Guardrails (diet hierarchy, allergen synonyms, `> ₹2,000` reconfirm, XML escaping & prompt-injection stripping) | Done |
| **M6** | Evals (`eval/run_eval.py` — `40` intents + `15` traps, `100.0%` success, `0` violations, results in `eval/results.json`) | Done |
| **G1** | Streaming SSE replies with always-visible tool-call trace pills + expandable `Details` | Done |
| **G2** | Preference memory from past orders (`"Your usual (<dish>) from <restaurant>?"` + 1-tap reorder) | Done |
| **G3** | Live order tracking pushed directly into Genie Chat via SSE (`GET /api/orders/:id/events`) with progress bar & ETA | Done |
| **Bonus** | Voice ordering (speech in/out + hands-free auto-interrupt with fuzzy echo guard), Hinglish, Group Orders (`Single`/`Multi`, host-only switch lock, Group Order ID copy), live Weather & Time Picks (`?refresh=1` + dynamic criteria) | Done |

---

## Walkthrough Talking Points

1. **Why the `confirmation_id` lives in code (not the prompt):** LLMs can hallucinate `"yes"` or be fooled by prompt injection in restaurant descriptions. Storing a short-lived HMAC-SHA256 `confirmation_id` bound to `user_id`, `cart_version`, and sorted item digest in PostgreSQL — consumed atomically via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING` — guarantees `place_order` cannot fire twice, on a modified cart, or without explicit confirmation.
2. **How Genie decides to ask versus act:** `backend/src/agent.js` follows a 3-state planner (`CLARIFY`, `MUTATE`, `AWAIT_CONFIRM`). Clear dish/restaurant requests execute safe read/cart tools immediately; ambiguous requests ask one crisp clarifying question; `place_order` always requires an unexpired `preview_order` confirmation (and a second confirmation above `₹2,000`).
3. **Real bugs caught & fixed during evals:**
   - `search_restaurants` originally only searched `r.name` and `r.cuisine`, so `"Masala Dosa"` missed South Indian venues and matched North Indian `Dosa Junction 97`. Fixed `listRestaurants()` to search `dishes.name` and rank dish-serving restaurants first.
   - Stale `confirmation_id` caused `"Okay so order one now"` (after pivoting to biryani) to place a previous preview. Tightened `looksLikeConfirm` to require an explicit short confirmation immediately following a preview turn, and cleared frontend `pendingCidRef` on topic switches.
   - `eval/run_eval.py` expected `structuredContent` / `items` / `SAFETY_BLOCK` from an earlier Python prototype — updated to read standard MCP JSON `content[0].text` (`dishes`, `SAFETY_VIOLATION`, `injection_flagged`).

---

## AI Usage Log

Built by Nanthini K using Gemini as a coding/debugging pair-programmer for architecture scaffolding, React UI iteration, TypeScript/CSS fixes, MCP security test harnesses, and eval alignment. All core logic, dataset verification, live testing (`./verify_all.sh`, `eval/run_eval.py`), and Render deployment configuration were reviewed, tested, and verified directly on macOS.
