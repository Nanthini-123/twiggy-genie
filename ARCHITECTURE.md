# Twiggy Genie — Architecture & Security Design

## 1. System Diagram

```mermaid
flowchart LR
    U["Web User / Voice (React + Vite)"] --> CHAT["POST /api/chat (SSE)"]
    U --> REST["REST /api/*"]
    U --> SSE["GET /api/orders/:id/stream (SSE)"]
    C["Claude Desktop / Cursor / Grader"] -->|"Bearer + Origin check"| MCP["POST /mcp (8 Tools Only)"]

    CHAT --> PLAN["3-State Planner\nCLARIFY | MUTATE | AWAIT_CONFIRM"]
    PLAN --> MCP
    MCP --> SVC["Shared Policy & Commerce Service\n(policy.py + commerce.py + memory.py)"]
    REST --> SVC
    SSE --> DB

    SVC -->|"SQLAlchemy 2.0 + asyncpg"| DB[("PostgreSQL\nNeon / Supabase")]
```

## 2. Data Model (ERD)

```mermaid
erDiagram
    users ||--o{ api_tokens : owns
    users ||--|| carts : has
    carts ||--o{ cart_items : contains
    restaurants ||--o{ dishes : serves
    dishes ||--o{ cart_items : referenced_by
    users ||--o{ order_confirmations : mints
    users ||--o{ orders : places
    order_confirmations ||--|| orders : "consumed_by (UNIQUE)"
    group_orders ||--o{ group_participants : includes
```

- **Exact dataset IDs preserved:** `restaurants` (`R001`–`R120`), `dishes` (`D0001`–`D3000`).
- **Real data quirks handled:** `spice_level` `CHECK (BETWEEN 0 AND 5)`, `veg_type: "egg"` normalized to `"eggetarian"`.
- **Indexes:** `restaurants(city, is_open, rating DESC)`, `dishes(restaurant_id, diet, is_jain, price)`, `orders(user_id, created_at DESC)`, `api_tokens(user_id)`.

## 3. Atomic `confirmation_id` & Optimistic `cart_version` Flow

```mermaid
sequenceDiagram
    participant Client as Agent / MCP Client
    participant Svc as commerce.py
    participant DB as PostgreSQL

    Client->>Svc: add_to_cart(dish_id, qty)
    Svc->>DB: Safety check + UPDATE carts SET version = version + 1
    Client->>Svc: preview_order()
    Svc->>Svc: digest = HMAC-SHA256(user_id, cart_version, sorted items)
    Svc->>DB: INSERT order_confirmations (TTL=300s, used_at=NULL)
    Svc-->>Client: confirmation_id (requires_reconfirm if > ₹2,000)

    Client->>Svc: place_order(confirmation_id, reconfirmed)
    Svc->>DB: UPDATE order_confirmations SET used_at = NOW()<br/>WHERE confirmation_id=$1 AND user_id=$2<br/>AND used_at IS NULL AND expires_at > NOW()<br/>AND cart_version=$3 AND cart_digest=$4<br/>AND (requires_reconfirm=FALSE OR reconfirmed=TRUE)<br/>RETURNING ...
    alt 0 rows returned
        DB-->>Client: isError=True (CART_CHANGED / CONFIRMATION_USED / RECONFIRM_REQUIRED)
    else 1 row returned
        Svc->>DB: INSERT orders + DELETE cart_items + version++
        DB-->>Client: Order created (PLACED)
    end
```

## 4. Stateless `/mcp` Transport Notes

- Mounted inside FastAPI (`backend/app/mcp/server.py`) at `/mcp`.
- **Origin guard:** Returns `403` when an untrusted browser `Origin` header is present (absent `Origin` permitted for non-browser CLI/grader clients).
- **Bearer auth:** Hashes incoming token with SHA-256 and queries `api_tokens JOIN users WHERE expires_at > NOW()`; returns `401` if missing, invalid, or expired.
- **Request isolation:** Stores authenticated `UserProfile` in a `contextvars.ContextVar` scoped strictly to the current request and reset in `finally`.
- **Recoverable errors:** Domain rejections (`SAFETY_BLOCK`, `RESTAURANT_CLOSED`, `RECONFIRM_REQUIRED`, `CART_CHANGED`) return `isError=True` with `CODE: reason` text rather than unhandled `500` responses.

## 5. Honest Trade-Offs

- **Single-restaurant carts:** Keeps Haversine ETA, `cart_digest`, and status simulation deterministic and simple, trading off multi-restaurant checkout.
- **In-memory Open-Meteo cache (15 min):** Fast and zero-infra (no Redis dependency) for a solo deployment; resets on backend restart.
- **Deterministic fallback planner:** Ensures 100% uptime and zero cost when `GEMINI_API_KEY` is absent or rate-limited, while `google-genai` (Gemini 2.5 Flash) handles open-ended natural language when keyed.
- **Simulated SSE order progression:** Advances `PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED` deterministically on Postgres with `Last-Event-ID` replay rather than external courier webhooks.
