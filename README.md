# Twiggy Genie (Node.js / Express Edition)

Full-stack AI food-ordering platform built with **Node.js + Express (ESM) + PostgreSQL + Remote Streamable HTTP `/mcp` + Gemini 2.5 Flash + React/Vite/Tailwind**.

## Quick Start (macOS `zsh`)

```zsh
cd ~/Downloads && unzip -o twiggy-genie-node.zip && cd twiggy-genie-node && GEMINI_API_KEY="YOUR_NEW_GEMINI_API_KEY" ./start.sh
```

`start.sh` frees ports `3001` & `5173`, auto-generates `JWT_SECRET` and `CONFIRMATION_HMAC_SECRET` in `.env`, installs npm packages, applies `backend/db/schema.sql`, seeds `data/` if present, and launches both servers.

## Run Unit & Guardrail Tests

```zsh
cd ~/Downloads/twiggy-genie-node/backend && npm test
```

## Exact 8 MCP Tools (`POST /mcp`)
Requires `Authorization: Bearer <token>` (`401` on missing/invalid) and validates `Origin` (`403` on untrusted):
1. `search_restaurants` (summaries wrapped in `<untrusted_merchant_data>`)
2. `get_menu` (`safe_for_user` + `blocked_reason`)
3. `add_to_cart` (blocks closed venues, diet mismatches, allergen synonyms)
4. `view_cart` (`cart_version` + `exceeds_high_value_threshold`)
5. `preview_order` (issues 5-min single-use `confirmation_id` bound to HMAC-SHA256 digest)
6. `place_order` (atomic `UPDATE ... WHERE used_at IS NULL AND expires_at > NOW() RETURNING`)
7. `track_order`
8. `cancel_order`

## Interview Walkthrough Cheat Sheet (Node.js Edition)
- **Why `confirmation_id` lives in code (not the prompt):** LLMs can be fooled by prompt injection in restaurant descriptions. Storing a short-lived HMAC-SHA256 `confirmation_id` tied to `user_id`, `cart_version`, and item digest in PostgreSQL and consuming it via an atomic `UPDATE ... RETURNING` guarantees `place_order` can never fire twice, on a stale cart, or without user approval.
- **How Genie decides Ask vs. Act:** A 3-state planner in `backend/src/agent.js`: `CLARIFY` (1 crisp question when ambiguous), `MUTATE` (calls safe read/cart tools directly when constraints are clear), `AWAIT_CONFIRM` (calls `preview_order`, waits for explicit `"yes"`, plus a second confirmation above `₹2,000`).
- **How guardrails stop allergen/diet/injection traps:** Every MCP tool calls `backend/src/policy.js` before mutating PostgreSQL — expanding Indian/English allergen synonyms (`groundnut`→`peanut`, `lactose`/`paneer`→`dairy`, `kaju`→`tree_nut`), enforcing `jain < veg < eggetarian < nonveg`, stripping injection phrases, and XML-escaping merchant text inside `<untrusted_merchant_data>`.
