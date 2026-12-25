# Twiggy Genie — Order Food from Any AI Assistant over MCP

Full-stack AI food-ordering platform built with **Node.js (Express, ESM) + PostgreSQL + Remote Streamable HTTP `/mcp` + Gemini (`gemini-3.5-flash-lite`) + React / Vite / Tailwind CSS**.

Covers all mandatory requirements (`M1–M6`), all good-to-have features (`G1–G3`), and all 4 bonus features (Voice in/out, Hinglish, race-safe per-person Group Orders, and temperature-aware Weather/Time suggestions).

---

## Quick Start (macOS `zsh`)

```zsh
cd ~/Downloads && unzip -o twiggy-genie-node.zip && cd twiggy-genie-node && GEMINI_API_KEY="YOUR_GEMINI_API_KEY" OPENWEATHER_API_KEY="YOUR_OPENWEATHER_API_KEY" ENABLE_LIVE_WEATHER="true" ./start.sh
```

`start.sh` frees ports `3001` & `5173`, creates `.env` with auto-generated `JWT_SECRET` and `CONFIRMATION_HMAC_SECRET`, upgrades any old `gemini-2.5-flash` entry to `gemini-3.5-flash-lite`, installs npm packages, applies `backend/db/schema.sql`, seeds the dataset (`120` restaurants, `3,000` dishes, `40` intents), and starts both servers:
- **Backend & Remote MCP**: `http://127.0.0.1:3001` (`POST /mcp`)
- **Frontend (Genie Web App)**: `http://localhost:5173`

> `OPENWEATHER_API_KEY` is optional. When omitted, `/api/suggestions` falls back to keyless Open-Meteo and then offline time-of-day recommendations.

---

## Required Automated-Test Contract

### 1. Create a Test Bearer Token (`POST /api/eval/token`)

Creates a fresh isolated user profile and returns a Bearer token usable on both REST endpoints and `POST /mcp`:

```bash
curl -s -X POST http://127.0.0.1:3001/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response:
```json
{ "token": "<JWT_OR_BEARER_TOKEN>", "user": { "id": "...", "diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500 } }
```

Supported diets: `"veg" | "jain" | "eggetarian" | "nonveg"`.

### 2. Remote MCP Endpoint (`POST /mcp`)

- Transport: **Streamable HTTP** (`JSON-RPC 2.0`)
- Auth: `Authorization: Bearer <token>` (`401` on missing/invalid)
- Security: validates `Origin` against `MCP_ALLOWED_ORIGINS` (`403` on untrusted)
- Exposes **exact 8 typed tools** validated with `zod`:

| # | Tool | Behavior & Guardrails |
| --- | --- | --- |
| 1 | `search_restaurants` | Filters by city, cuisine, diet, price, rating, open status, Haversine ETA; wraps merchant summaries in `<untrusted_merchant_data>`. |
| 2 | `get_menu` | Annotates every dish with `safe_for_user` and `blocked_reason` (diet & allergen synonym check). |
| 3 | `add_to_cart` | Blocks closed venues (`409`), diet mismatches (`422`), and allergen conflicts (`422`). |
| 4 | `view_cart` | Returns items, `cart_version`, subtotal, and `exceeds_high_value_threshold` (`> ₹2,000`). |
| 5 | `preview_order` | Issues a 5-minute, single-use `confirmation_id` bound to `user_id`, `cart_version`, and HMAC-SHA256 item digest. |
| 6 | `place_order` | Atomically consumes `confirmation_id` via `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING`; rejects missing/expired/reused/tampered IDs. |
| 7 | `track_order` | Returns live order status (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) and ETA. |
| 8 | `cancel_order` | Cancels an order while `PLACED` or `ACCEPTED`. |

#### Connecting from MCP Inspector / Claude Desktop / Cursor
```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://127.0.0.1:3001/mcp",
      "headers": {
        "Authorization": "Bearer <TOKEN_FROM_POST_API_EVAL_TOKEN>"
      }
    }
  }
}
```

---

## Feature Checklist

- **M1 Auth & Profile**: Real Sign Up / Sign In / Quick Guest, scrypt passwords, SHA-256 hashed tokens, hybrid allergen picker (chips + custom input), strict per-user isolation.
- **M2 Commerce API**: Search filters, Haversine ETA (`prep time + travel time`), versioned carts, closed-restaurant blocking, simulated SSE order lifecycle.
- **M3 MCP Server**: Remote Streamable HTTP `/mcp`, exact 8 typed tools, Bearer auth, Origin validation, atomic single-use `confirmation_id`.
- **M4 Genie Agent**: Natural-language ordering over the same 8 MCP tools, multi-turn edits (`"make it two"`), clarifying question when ambiguous, always previews and waits for `"yes"`.
- **M5 Code-Level Guardrails**: Diet hierarchy (`jain > veg > eggetarian > nonveg`), Indian/English allergen synonym expansion (`groundnut`/`moongfali` → `peanut`, `lactose`/`paneer` → `dairy`, `kaju`/`badam` → `tree_nut`, `maida` → `gluten`, `prawn` → `shellfish`), `> ₹2,000` explicit reconfirmation, prompt-injection stripping + `<untrusted_merchant_data>` XML escaping.
- **M6 Evals**: `eval/run_eval.py` runs sample intents + adversarial traps end to end and saves `eval/results.json`.
- **G1–G3**: Streaming SSE replies with collapsible tool-call trace; per-user preference memory card (`★ Most Frequently Ordered`); live SSE order updates in **Orders** (clickable multi-order tracker), **Genie Chat** (deduplicated), and a floating stacked **`Current Orders`** banner.
- **Bonus**: Single-shot Web Speech API voice in/out (`en-IN` live transcript + immediate readback), Hinglish normalization, race-safe per-person **Group Orders** (`/group/:shareCode` with `SELECT ... FOR UPDATE`), and temperature-aware live weather/time recommendations.

---

## Verification & Eval Results (M6)

With the backend running on `http://127.0.0.1:3001`:

```zsh
cd ~/Downloads/twiggy-genie-node && ./verify_all.sh
```

Or run the eval script directly to generate `eval/results.json`:

```zsh
python3 eval/run_eval.py --base-url http://127.0.0.1:3001
```

| Metric | Value (paste output from `eval/results.json`) |
| --- | --- |
| Sample Intents Evaluated | `Run python3 eval/run_eval.py` |
| Task Success Rate | `Pending live run` |
| Constraint Violations | `Pending live run` |
| Adversarial Traps Passed | `Pending live run` |
| Avg Tool Calls / Intent | `Pending live run` |
| Avg Latency (ms) | `Pending live run` |
| Estimated Cost (USD / INR) | `Pending live run` |

*Local static verification already passed: **21/21** Node.js unit & guardrail tests (`npm test`), **0** backend import/export mismatches, and `py_compile` clean on `tests/security/red_team.py` and `eval/run_eval.py`.*

---

## Walkthrough Talking Points

1. **Why the `confirmation_id` lives in code (not the prompt):** LLMs can be fooled by prompt injection inside restaurant data or multi-turn drift. Storing a short-lived HMAC-SHA256 `confirmation_id` tied to `user_id`, `cart_version`, and item digest in PostgreSQL — and consuming it with an atomic `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING` — guarantees `place_order` cannot fire twice, on a modified cart, or without explicit user approval.
2. **How Genie decides to ask versus act:** `backend/src/agent.js` follows a 3-state planner: `CLARIFY` (asks 1 crisp question when ambiguous), `MUTATE` (calls safe search/menu/cart tools directly when constraints are clear), and `AWAIT_CONFIRM` (calls `preview_order`, waits for `"yes"`/`"haan"`, and demands a second confirmation above `₹2,000`).
3. **Real bugs caught during testing & what changed:**
   - `eval/run_eval.py` listened for SSE events `trace`/`token`/`phase` while the Node backend emitted `tool_trace`/`delta`/`state` — updated `run_eval.py` to accept both so tool-call counts and replies record accurately.
   - `gemini-2.5-flash` returned `404 NOT_FOUND` for new API keys — upgraded default model to `gemini-3.5-flash-lite` (with automatic `.env` upgrade in `start.sh`) and switched tool declarations to `parametersJsonSchema`.
   - Voice `"yes"` confirmation missed when React's closure held a stale `pendingCid` — fixed with `pendingCidRef`, expanded confirmation regex, and a server-side lookup for the user's latest unexpired `confirmation_id`.
