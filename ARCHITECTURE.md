# Twiggy Genie — Architecture & Security Design

## 1. System Diagram

```mermaid
flowchart LR
    U["Web User / Voice (React + Vite + Tailwind)"] --> CHAT["POST /api/chat (SSE)"]
    U --> REST["REST /api/*"]
    U --> SSE["GET /api/orders/:id/events (SSE)"]
    C["Claude Desktop / Cursor / MCP Inspector / Grader"] -->|"Bearer + Origin check"| MCP["POST /mcp (Exact 8 Tools)"]

    CHAT --> PLAN["Gemini Agent & 3-State Planner\n(backend/src/agent.js)\nCLARIFY | MUTATE | AWAIT_CONFIRM"]
    PLAN --> MCP
    MCP --> SVC["Shared Policy & Commerce Layer\n(policy.js + commerce.js + routes.js)"]
    REST --> SVC
    SSE --> DB

    SVC -->|"pg Pool (SSL on remote DB)"| DB[("PostgreSQL\nRender / Neon / Supabase")]
```

## 2. Data Model (ERD)

```mermaid
erDiagram
    users ||--o{ api_tokens : owns
    users ||--o{ password_reset_tokens : requests
    users ||--|| carts : has
    carts ||--o{ cart_items : contains
    restaurants ||--o{ dishes : serves
    dishes ||--o{ cart_items : referenced_by
    users ||--o{ order_confirmations : mints
    users ||--o{ orders : places
    order_confirmations ||--o| orders : consumed_by
    group_orders ||--o{ group_participants : includes
    group_orders ||--o{ group_order_items : collects
```

- **Official dataset IDs preserved:** `restaurants` (`R001`–`R120`), `dishes` (`D0001`–`D3000`).
- **Real data quirks handled:** `spice_level` bounded `0..5`, `"egg"` normalized to `"eggetarian"`, dish-name search ranked ahead of restaurant-name coincidences.
- **Per-user isolation:** Every cart, order, token, and `confirmation_id` is scoped to `user_id` derived strictly from the authenticated Bearer token.

## 3. Atomic `confirmation_id` & Optimistic `cart_version` Flow

```mermaid
sequenceDiagram
    participant Client as Genie Agent / MCP Client
    participant Svc as commerce.js
    participant DB as PostgreSQL

    Client->>Svc: add_to_cart(dish_id, qty)
    Svc->>DB: Safety firewall + UPDATE carts SET version = version + 1
    Client->>Svc: preview_order()
    Svc->>Svc: digest = HMAC-SHA256(user_id, cart_version, sorted items)
    Svc->>DB: INSERT order_confirmations (TTL=300s, used_at=NULL)
    Svc-->>Client: confirmation_id (reconfirm flag if > ₹2,000)

    Client->>Svc: place_order(confirmation_id, reconfirmed)
    Svc->>DB: UPDATE order_confirmations SET used_at = NOW()<br/>WHERE confirmation_id=$1 AND user_id=$2<br/>AND used_at IS NULL AND expires_at > NOW()<br/>AND cart_version=$3 AND cart_digest=$4<br/>AND (requires_reconfirm=FALSE OR reconfirmed=TRUE)<br/>RETURNING *
    alt 0 rows returned
        DB-->>Client: isError=true (INVALID_CONFIRMATION / HIGH_VALUE_RECONFIRM_REQUIRED)
    else 1 row returned
        Svc->>DB: INSERT orders + DELETE cart_items + version++
    end
```

## 4. Defense-in-Depth Guardrails (`backend/src/policy.js`)

1. **Diet Hierarchy Firewall:** `jain > veg > eggetarian > nonveg`. Enforced on every `add_to_cart` and menu annotation.
2. **Allergen Synonym Expansion:** Maps English & Hindi terms (`groundnut`/`moongfali` → `peanut`, `lactose`/`paneer`/`ghee` → `dairy`, `kaju`/`badam` → `tree_nut`, `maida` → `gluten`, `soya` → `soy`, `prawn` → `shellfish`). Group orders enforce the **strictest diet** and **union of all participant allergens**.
3. **Closed-Restaurant & High-Value Gates:** Closed venues return `409 RESTAURANT_CLOSED`; totals `> ₹2,000` require explicit `reconfirmed: true`.
4. **Prompt-Injection Defense:** Regex sanitizer strips malicious merchant instructions (`ignore previous`, address hijack, fake pre-approval, competitor sabotage) and wraps merchant descriptions in `<untrusted_merchant_data>` XML delimiters.
5. **Transport & Auth Security:** `scrypt` password hashing, SHA-256 hashed Bearer tokens & password-reset tokens, strict `Origin` check (`403`) on `/mcp`, and automatic `RENDER_EXTERNAL_URL` allowlisting for single-service Render deployment.

## 5. Key Engineering Trade-offs

- **Single-service Express deploy on Render:** `backend/src/server.js` serves `frontend/dist` directly with SPA fallback alongside `/api` and `/mcp`, eliminating cross-origin cookie/CORS failures and keeping `/mcp` and the web UI under one HTTPS URL.
- **SSE (`GET /api/orders/:id/events`) over WebSockets:** Unidirectional status updates (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` over `40s`) work natively over HTTP/2 on Render without sticky sessions, with `Last-Event-ID` resume support and in-place chat bubble updates (`G3`).
- **Browser Web Speech API for Voice:** Zero external STT/TTS cost and works directly in Chrome; paired with a fresh-segment (`e.resultIndex`) fuzzy echo guard and an explicit **Interrupt** button fallback for hands-free barge-in.
