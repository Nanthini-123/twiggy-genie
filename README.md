# Twiggy Genie - India AI Open Round 2

**AI food ordering from any assistant over Remote MCP — Node.js (Express, ESM), PostgreSQL (Neon), Gemini (`gemini-3.5-flash-lite`), and React / Vite / Tailwind CSS.**

Twiggy Genie pairs a commerce backend and a stateless Streamable HTTP MCP server (`8` typed Zod tools) with a conversational web agent supporting English, Hinglish, continuous voice ordering with barge-in, race-safe group orders, live IST weather/time recommendations, and real-time SSE order tracking.

## Live Production Service

| Endpoint | URL |
| :--- | :--- |
| **Web App, REST API & SPA** | https://twiggy-genie-dl7h.onrender.com |
| **Health Check** | https://twiggy-genie-dl7h.onrender.com/health |
| **Eval Token Issuer** | `POST https://twiggy-genie-dl7h.onrender.com/api/eval/token` |
| **Remote Streamable HTTP MCP** | `POST https://twiggy-genie-dl7h.onrender.com/mcp` |
| **Source Repository** | https://github.com/Nanthini-123/twiggy-genie |

*Deployed as one unified Render Web Service (Singapore) backed by Neon PostgreSQL (`ap-southeast-1`), seeded with `120` restaurants (`R001–R120`) and `3,000` dishes (`D0001–D3000`). Free-tier Render instances spin down when idle; the first cold request may take ~30–50 seconds.*

## Scoreboard & Verification Results

Every number below was produced by live runs against the codebase and deployed cloud endpoint:

| Suite | Target | Result |
| :--- | :--- | :--- |
| `backend/test/policy.test.js` | Unit & Guardrails | **`22 / 22` passed** |
| `tests/mcp/verify_mcp.py` | Live Render `/mcp` | **`8 / 8` passed** |
| `tests/security/red_team.py` | Live Render (`RT01–RT15`) | **`15 / 15` passed, `0` failed** |
| `tests/e2e/verify_e2e.py` | API Smoke Suite | **`5 / 5` passed** |
| `eval/run_eval.py` | `40` intents + `15` traps | **`55 / 55` (`100.0%`), `0` violations** |
| MCP Inspector v1.0.10 | Live Streamable HTTP | **Connected (`twiggy-genie-mcp` v1.0.0, `8` tools)** |

### 55-Case Evaluation Metrics (`eval/run_eval.py`)

| Metric | Result |
| :--- | ---: |
| Total cases (dataset intents + adversarial traps) | `55` (`40` + `15`) |
| Task success rate | **`100.0%`** |
| Constraint violations | **`0` (`0.00%`)** |
| Average tool calls / task | `2.60` |
| Avg / p95 latency | `2904ms` / `10666ms` |
| Estimated token cost | `$0.00347` (`₹0.29`) |

## Grader Contract & Test Access

### 1. Mint an isolated eval user token (`POST /api/eval/token`)

```bash
curl -sS -X POST "[https://twiggy-genie-dl7h.onrender.com/api/eval/token](https://twiggy-genie-dl7h.onrender.com/api/eval/token)" \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Returns `201 Created` with `{"token":"<BEARER_TOKEN>","user":{...}}`. Every cart, order, and `confirmation_id` is isolated strictly to that user. Inside the web app, judges can also register any account, reset/change passwords, delete accounts, or use **Quick Guest**.

### 2. Verify `/mcp` authentication (`401` without Bearer)

```bash
curl -sS -o /dev/null -w "NO_AUTH_HTTP=%{http_code}\n" \
  -X POST "[https://twiggy-genie-dl7h.onrender.com/mcp](https://twiggy-genie-dl7h.onrender.com/mcp)" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

### 3. Exact 8 MCP Tools (Zod-validated)

1. `search_restaurants` — Filters by city, cuisine, diet, price, rating, open status, Haversine ETA, and dish names (`dishes.name`). Merchant summaries are sanitized and wrapped in `<untrusted_merchant_data>`.
2. `get_menu` — Returns dishes annotated with `safe_for_user` and `blocked_reason`.
3. `add_to_cart` — Enforces closed-venue block (`409`), diet hierarchy (`422`), and allergen synonym firewall (`422`).
4. `view_cart` — Returns grouped items, `cart_version`, subtotal, and `> ₹2,000` flag.
5. `preview_order` — Mints a 5-minute single-use HMAC-SHA256 `confirmation_id` bound to `user_id`, `cart_version`, and sorted item digest.
6. `place_order` — Atomically consumes `confirmation_id` via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING`; blocks missing, expired, reused, tampered, or un-reconfirmed (`> ₹2,000`) orders.
7. `track_order` — Returns live simulator status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) and ETA.
8. `cancel_order` — Cancels orders while `PLACED` or `ACCEPTED`.

### 4. Connect from MCP Inspector / Claude Desktop / Cursor

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "[https://twiggy-genie-dl7h.onrender.com/mcp](https://twiggy-genie-dl7h.onrender.com/mcp)",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

For **MCP Inspector**, run `npx @modelcontextprotocol/inspector`, choose **Streamable HTTP**, set URL to `https://twiggy-genie-dl7h.onrender.com/mcp`, and pass header `Authorization: Bearer <TOKEN>`.

## Re-run the Suites Against Live Cloud

```zsh
export LIVE_URL="[https://twiggy-genie-dl7h.onrender.com](https://twiggy-genie-dl7h.onrender.com)"
node --test backend/test/policy.test.js
python3 tests/mcp/verify_mcp.py --base-url "$LIVE_URL" --origin "$LIVE_URL"
python3 tests/security/red_team.py --base-url "$LIVE_URL"
python3 eval/run_eval.py --base-url "$LIVE_URL" --intents data/twiggy_genie_v1/intents.json --limit 40 --delay 4.5
```

## Local Setup & Environment

```zsh
git clone [https://github.com/Nanthini-123/twiggy-genie.git](https://github.com/Nanthini-123/twiggy-genie.git)
cd twiggy-genie
./start.sh
```

`start.sh` installs backend/frontend packages, generates `.env` secrets if missing, applies `backend/db/schema.sql`, seeds `120` restaurants and `3,000` dishes from `data/`, and launches backend (`:3001`) and frontend (`:5173`).

Key `.env.example` variables: `NODE_ENV`, `PORT`, `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_MODEL` (`gemini-3.5-flash-lite`), `JWT_SECRET`, `CONFIRMATION_HMAC_SECRET`, `ENABLE_LIVE_WEATHER`, `OPENWEATHER_API_KEY` (optional), `SSE_STEP_INTERVAL_MS` (`10000`), `CORS_ORIGINS`, and `MCP_ALLOWED_ORIGINS` (`RENDER_EXTERNAL_URL` is automatically allowlisted on Render).

## Feature Checklist

| ID | Capability | Status |
| :--- | :--- | :--- |
| **M1** | Auth & Profile (`scrypt` hashing, Bearer sessions, forgot/reset/change password, delete account, per-user isolation) | Done |
| **M2** | Commerce API (multi-filter + dish-name search, Haversine ETA, closed-venue `409`, 40s lifecycle simulator) | Done |
| **M3** | Remote Streamable HTTP `/mcp` (`8` typed Zod tools, `401` auth, `403` origin check, atomic `confirmation_id`) | Done |
| **M4** | Genie Agent (5-step Gemini tool loop, multi-turn context, live DB state awareness, clarifying question, preview + yes, `429` fail-fast cooldown) | Done |
| **M5** | Code-level Guardrails (`jain > veg > eggetarian > nonveg`, allergen synonyms, `> ₹2,000` reconfirm, XML prompt-injection defense) | Done |
| **M6** | Reproducible 55-case eval harness (`eval/run_eval.py`) with logged metrics | Done |
| **G1** | SSE streaming replies + always-visible tool-call trace pills & expandable `Details` | Done |
| **G2** | Preference memory from past delivered orders (1-tap reorder matched strictly to the same restaurant) | Done |
| **G3** | Live SSE order tracking inside chat + always-visible **Track Current Orders** top drawer (4s auto-poll) | Done |
| **Bonus** | Voice in/out (`1.9s` pause timer, price/ETA echo-loop suppression, instant barge-in), Hinglish, Group Orders (`Single`/`Multi`, host-only checkout & switch lock, strictest diet & allergen union), live IST (`Asia/Kolkata`) weather & time picks | Done |

## Walkthrough Highlights

- **Why `confirmation_id` is enforced in code:** LLMs cannot be trusted as the sole authorization gate. Binding a short-lived HMAC-SHA256 `confirmation_id` to `user_id`, `cart_version`, and sorted item digest in PostgreSQL — consumed atomically via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING` — blocks replayed, expired, cross-user, tampered, and high-value un-reconfirmed orders even under prompt injection.
- **Ask vs. act decision boundary:** Genie uses a 3-state planner (`CLARIFY → MUTATE → AWAIT_CONFIRM`). Clear queries run read/cart tools immediately; ambiguous requests ask one focused question; `place_order` always pauses after `preview_order` for explicit confirmation (and double-confirms above `₹2,000`).
- **Key bugs caught & resolved:** UTC vs. IST timezone mismatch on Render (`getIstHour()` using `Asia/Kolkata`), `429` retry amplification (`geminiCooldownUntil` fail-fast cooldown), speaker-bleed voice echo loops (`isPriceOrEtaEchoFragment` + `1.9s` pause timer), non-host visibility of group checkout button, and dish-name ranking in `search_restaurants`.

See `ARCHITECTURE.md` for the system flowchart, PostgreSQL ERD, atomic `confirmation_id` sequence diagram, and engineering trade-offs.

## AI Usage Log

Built solo by **Nanthini K** with Gemini as a development and debugging assistant across architecture scaffolding, Express/PostgreSQL implementation, React/Vite/Tailwind styling (Midnight Slate + Royal Indigo), MCP security verification scripts, and real-world bug fixes (IST timezone conversion on Render, `429` cooldown, voice echo-loop suppression, host-only group checkout guard, and live SSE order tracking). All test suites and live cloud deployments were executed and verified directly by the author.
