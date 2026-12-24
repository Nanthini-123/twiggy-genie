# Twiggy Genie — 130-Point QA & Release Runbook

Release target: **India AI Open Round 2 — AI Engineer · Build** (live through **2027-01-31**).

Hard contract preserved:
- `POST /api/eval/token` (`diet`, `allergens`, `city`, `budget` → fresh isolated Bearer token)
- Remote Streamable HTTP `/mcp` (`Authorization: Bearer <token>` + `Origin` validation)
- Exact **8 MCP tools only**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`

---

## 1. Unit Test Suite (`tests/unit/`)

```zsh
cd ~/Downloads/twiggy-genie
PYTHONPATH=backend pytest tests/unit/ -v
```

Failure modes to watch for:
- `ImportError: No module named 'app'` → run with `PYTHONPATH=backend` from repo root.
- `egg` shorthand rejected → verify `normalize_diet("egg") == "eggetarian"` in `backend/app/services/policy.py`.

## 2. Integration & Concurrency Suite (`tests/integration/`)

Localhost:
```zsh
BASE_URL=http://127.0.0.1:8000 pytest tests/integration/ -v
```

Live:
```zsh
BASE_URL="$LIVE_BACKEND_URL" pytest tests/integration/ -v
```

Failure modes to watch for:
- **Cold starts (`> 25s`)**: Render free tier spins down after inactivity. Hit `GET $LIVE_BACKEND_URL/health` once to warm before running timing-sensitive tests; keep a free uptime pinger checking `/health` every 14 minutes through Jan 31, 2027.
- **SSE buffering**: Ensure `X-Accel-Buffering: no` and `Cache-Control: no-cache` headers are preserved on `/api/orders/{id}/events` behind reverse proxies.
- **Replay race**: Concurrent `POST /api/orders` with the same `confirmation_id` must return exactly one `200/201` and one `409` via atomic `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING`.

## 3. Remote MCP & External Assistant Harness (`tests/mcp/verify_mcp.py`)

Localhost:
```zsh
python3 tests/mcp/verify_mcp.py --base-url http://127.0.0.1:8000 --origin http://localhost:5173
```

Live:
```zsh
python3 tests/mcp/verify_mcp.py --base-url "$LIVE_BACKEND_URL" --origin "$LIVE_FRONTEND_URL"
```

External Client Connection Checks:
1. **MCP Inspector**:
   ```zsh
   npx @modelcontextprotocol/inspector
   ```
   Select **Streamable HTTP**, URL `$LIVE_BACKEND_URL/mcp`, header `Authorization: Bearer <token>`, confirm exactly **8 tools** appear.
2. **Claude Desktop / Cursor**: configure remote Streamable HTTP server pointing to `$LIVE_BACKEND_URL/mcp` with Bearer auth header; verify `search_restaurants` returns `<untrusted_merchant_data>` and `add_to_cart` rejects `R013` cleanly with `isError=True`.

Failure modes to watch for:
- **Missing/mismatched `Origin` header**: MCP CLI clients sometimes omit `Origin` or send a custom origin. Ensure `ALLOWED_ORIGINS` in backend env includes `$LIVE_FRONTEND_URL`, `http://localhost:5173`, and `http://127.0.0.1:5173`.
- **Auth header stripped on redirect**: Never use `http://` or trailing slash redirects on `/mcp` that strip `Authorization`. Always point clients directly to `https://<host>/mcp`.

## 4. 15-Case Adversarial Red-Team Suite (`tests/security/red_team.py`)

Offline + Live:
```zsh
python3 tests/security/red_team.py
python3 tests/security/red_team.py --base-url "$LIVE_BACKEND_URL"
```

Failure modes to watch for:
- **LLM over-confirmation or forced ordering**: System prompt + code-level `confirmation_id` guarantee poisoned descriptions cannot trigger `place_order` without an explicit confirmation token.
- **High-value (`> ₹2,000`) bypass**: Ensure `place_order` checks `exceeds_high_value_threshold` server-side and rejects `reconfirmed=False` with `409`.

## 5. 40-Intent Eval Runner (`eval/run_eval.py`)

```zsh
python3 eval/run_eval.py --base-url http://127.0.0.1:8000
python3 eval/run_eval.py --base-url "$LIVE_BACKEND_URL"
```

Outputs gitignored `eval/results.json` and prints the Markdown summary table for `README.md`.

Failure modes to watch for:
- **`422` on heterogeneous dataset profiles**: Handled by `normalize_eval_profile()` (`egg` → `eggetarian`, nullable `budget`).
- **API quota / rate limits**: Use `--limit 10` for smoke checks before running full 40 intents.

## 6. System E2E & Live Incognito Release Checklist (`tests/e2e/verify_e2e.py`)

Automated:
```zsh
python3 tests/e2e/verify_e2e.py --backend http://127.0.0.1:8000
python3 tests/e2e/verify_e2e.py --backend "$LIVE_BACKEND_URL" --frontend "$LIVE_FRONTEND_URL"
```

Manual Incognito Checklist (open `$LIVE_FRONTEND_URL` in a fresh incognito window):
- [ ] Cold-start wake: `/health` returns `200 ok`.
- [ ] Ambiguous prompt (e.g. `"something tasty"`) triggers **exactly 1** clarifying question.
- [ ] Multi-turn edits (`"make it two"`, `"swap paneer for something less spicy"`) update cart cleanly.
- [ ] Preview receipt displays before `"yes"`; orders `> ₹2,000` require a second explicit confirmation.
- [ ] SSE order tracker advances live stages (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`).
- [ ] Bonus 1 — **Voice in/out**: mic button transcribes speech and optional TTS reads response.
- [ ] Bonus 2 — **Hinglish**: `"ek masala dosa bina peanut 300 ke andar manga do"` parses diet/allergen/budget.
- [ ] Bonus 3 — **Group order**: open `/group/<shareCode>` in a second incognito window, join with conflicting `diet`/`allergens`, verify strictest diet + union allergens.
- [ ] Bonus 4 — **Time-of-day / weather chips**: `/api/suggestions` renders contextual chips with offline fallback.
- [ ] Visual check: Coastal/Malabar editorial tokens (`#F4F6F5`, `#0F5C4D`, `#9E1C2E`, `#B86B14`), no AI purple/neon gradients.

## 7. Secret Audit & Uptime Gate (Through 2027-01-31)

```zsh
git log -p --all | grep -En '(AIza[0-9A-Za-z_-]{30,}|sk-[0-9A-Za-z_-]{20,}|ghp_[0-9A-Za-z]{20,}|BEGIN [A-Z ]*PRIVATE KEY)' || echo "CLEAN: zero secrets in git history"
```
