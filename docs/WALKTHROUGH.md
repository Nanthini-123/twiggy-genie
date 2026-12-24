# Twiggy Genie — 20-Minute AI Walkthrough Cheat Sheet

First-person, code-referenced talking points for the evaluation walkthrough.

## 1. Why `confirmation_id` Lives in Code (Not in the Prompt)
> "I never trust an LLM prompt to enforce transactional safety or prevent double-orders. In `backend/app/services/commerce.py`, every cart mutation atomically increments `carts.version`. When the agent calls `preview_order`, the backend computes an HMAC-SHA256 `cart_digest` over `(user_id, cart_version, sorted items)` using `compute_cart_digest()` (`backend/app/services/policy.py`), mints a single-use `confirmation_id` with a 5-minute TTL, and stores it in `order_confirmations`.
>
> When `place_order` runs, it executes a single atomic Postgres statement:
> ```sql
> UPDATE order_confirmations
> SET used_at = NOW(), reconfirmed = reconfirmed OR :reconfirmed
> WHERE confirmation_id = :cid
>   AND user_id = :uid
>   AND used_at IS NULL
>   AND expires_at > NOW()
>   AND cart_version = :cver
>   AND cart_digest = :digest
>   AND (requires_reconfirm = FALSE OR reconfirmed = TRUE OR :reconfirmed = TRUE)
> RETURNING confirmation_id, total_amount, requires_reconfirm, reconfirmed
> ```
> If the token was already used, expired, belongs to another user, was minted before a cart edit, or is over `₹2,000` without `reconfirmed=true`, zero rows return and the tool cleanly fails with `isError=True` (`CONFIRMATION_USED`, `CONFIRMATION_EXPIRED`, `INVALID_CONFIRMATION`, `CART_CHANGED`, or `RECONFIRM_REQUIRED`). That eliminates race conditions, replay attacks, and prompt-injection 'pre-approval' bypasses at the database layer."

## 2. How the 3-State Planner Decides `CLARIFY` vs. `MUTATE` vs. `AWAIT_CONFIRM`
> "My planner contract (`backend/app/services/planner_spec.md`) is implemented in `backend/app/routes/chat.py` and strictly backed by the exact same 8 MCP tool handlers (`backend/app/mcp/server.py`) with request-scoped `contextvars` auth:
> - **`CLARIFY`:** Fires when cuisine/dish or edit target is ambiguous (e.g., *'something nice'* or *'make it two'* on an empty cart). It emits **exactly one** concise clarifying question and performs zero cart mutations.
> - **`MUTATE`:** Fires when constraints are unambiguous (including Hinglish normalization via `normalize_hinglish()`). It runs read/cart tools directly, enforces hard diet/allergen/closed-restaurant firewalls *before* preference memory (`memory.py`) or weather/time boosts (`suggestions.py`), and surfaces recoverable `CODE: reason` rejections.
> - **`AWAIT_CONFIRM`:** Fires on checkout/preview intent. It always calls `preview_order` first, renders the receipt with tabular monospace `₹` total, ETA, and `confirmation_id`, and pauses for explicit user `'yes'` (plus a second confirmation checkbox when total `> ₹2,000`)."

## 3. One Real Eval Failure, Root Cause & Fix
> "On my very first run of `eval/run_eval.py` against the real `twiggy_genie_v1` `intents.json` file, it crashed immediately on **Intent #1** with `HTTP 422 Unprocessable Entity` on `POST /api/eval/token`.
> - **Root cause:** `intents.json` contains heterogeneous profile keys (`user_profile` vs. `profile`), shorthand `'egg'` instead of `'eggetarian'`, and nullable/missing `budget` values — which my strict Pydantic contract rightly rejected. (Separately, `dishes.json` had `spice_level: 0` even though `README.md` documented `1–5`.)
> - **Exact fix:** Added `normalize_eval_profile()` in `eval/run_eval.py` to map `'egg' → 'eggetarian'`, resolve nested profile dicts, and default missing budgets to `500`, and allowed `spice_level BETWEEN 0 AND 5` in `backend/db/schema.sql` and `backend/db/seed.py`.
> - **Before/after delta:** Jumped from `0 / 40` (`0.0%` completion, crash on `#1`) to **`40 / 40` (`100.0%` task success, `0` constraint violations, `p50: 4ms`, `p95: 6ms`, `avg tool calls: 0.97`)**, documented in `eval/FAILURE_ANALYSIS.md`."

## 4. Quick Security Highlights (If Asked)
- **Zero raw secrets in DB or repo:** Passwords use stdlib `scrypt`; bearer tokens are stored strictly as SHA-256 hashes in `api_tokens`.
- **Prompt-injection defense:** All 8 poisoned merchant descriptions (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged/stripped at seed time (`db/seed.py`) and wrapped in `<untrusted_merchant_data source="...">...</untrusted_merchant_data>` before reaching the model.
- **Multi-tenant isolation:** Every query scopes strictly by authenticated `user_id`; cross-user `confirmation_id` and `order_id` access always fails.
