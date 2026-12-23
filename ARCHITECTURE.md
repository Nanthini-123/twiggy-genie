# Twiggy Genie — System Architecture

## 1. Shared Service Layer

REST endpoints (`/api/*`), the Genie Web Agent (`/api/agent/chat`), and the stateless remote MCP endpoint (`/mcp`) all execute through the same async service layer (`app/services/commerce.py` and `app/services/policy.py`). Zero business logic is duplicated across transports.

## 2. Security & Integrity Controls

- **Token Storage:** Raw bearer tokens (`tg_<urlsafe>`) are returned once at creation and stored strictly as SHA-256 hashes in `api_tokens`.
- **Password Storage:** Stdlib `hashlib.scrypt` (`n=16384, r=8, p=1`) with per-user 16-byte random salt and `hmac.compare_digest`.
- **Stateless `/mcp`:** Every request re-authenticates from Postgres (`api_tokens JOIN users`) and validates the `Origin` header against `MCP_ALLOWED_ORIGINS` (`403` on untrusted origin, `401` on missing/invalid token).
- **Optimistic Carts & Single-Use Confirmations:** Every cart mutation atomically increments `carts.version`. `preview_order` mints an HMAC-SHA256–bound `confirmation_id` tied to `(user_id, cart_version, cart_digest)`. `place_order` consumes it atomically inside a single transaction using `UPDATE order_confirmations SET used_at = NOW() WHERE used_at IS NULL AND expires_at > NOW() ... RETURNING`.
- **Prompt-Injection Defense:** Seed-time scanner (`db/seed.py`) flags and strips imperative overrides, role prefixes, fake pre-approval claims, and address hijacks (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). All merchant descriptions reaching the LLM are wrapped in `<untrusted_merchant_data source="...">...</untrusted_merchant_data>` with XML escaping.
- **Diet & Allergen Firewall:** Enforced deterministically in code on menu annotation, `add_to_cart`, `preview_order`, and `place_order`. Supports canonical synonyms (`groundnut` → `peanut`, `kaju`/`badam` → `tree_nut`, `lactose`/`paneer`/`ghee` → `dairy`, `wheat`/`maida` → `gluten`, `soya`/`tofu` → `soy`).
- **> ₹2,000 Reconfirmation Gate:** Sets `requires_reconfirm = TRUE` when `total_amount > 2000`, refusing `place_order` with HTTP `428` / MCP `isError=True` unless `reconfirmed=True`.

## 3. SSE Lifecycle & `Last-Event-ID`

`GET /api/orders/{id}/stream` streams `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` over `text/event-stream` with `Cache-Control: no-cache, no-transform`, persisting each transition to Postgres and honoring `Last-Event-ID` on reconnect.

## 4. Coastal / Malabar Visual System

- Canvas: `#F4F6F5` (cool-ivory)
- Surface: `#FFFFFF` with `1px` rules (`#DCE2DF`)
- Ink: `#11181C` (slate-espresso)
- Accent: `#0F5C4D` (cardamom-teal)
- Safe / Blocked / Re-confirm: `#1F6E54` (sage) / `#9E1C2E` (kokum-crimson) / `#B86B14` (turmeric-amber)
- Typography: Tabular monospace strictly for prices (`₹240`), ETAs (`28m`), latency (`42ms`), and `confirmation_id`.
