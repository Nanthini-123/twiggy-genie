CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Users & Dietary Firewall Profiles
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE,
    password_hash TEXT,
    name TEXT NOT NULL DEFAULT 'Twiggy Diner',
    address TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT 'Bengaluru',
    diet TEXT NOT NULL DEFAULT 'veg'
        CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
    allergens TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    budget INTEGER NOT NULL DEFAULT 500
        CHECK (budget >= 0),
    is_eval_user BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. SHA-256 Hashed Bearer Tokens (never store raw tokens)
CREATE TABLE IF NOT EXISTS api_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Restaurants (exact dataset IDs R001..R120 preserved)
CREATE TABLE IF NOT EXISTS restaurants (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    cuisine TEXT NOT NULL,
    rating NUMERIC(3, 2) NOT NULL DEFAULT 4.0
        CHECK (rating >= 0 AND rating <= 5),
    is_open BOOLEAN NOT NULL DEFAULT TRUE,
    open_hours TEXT NOT NULL DEFAULT '10:00-23:00',
    price_band SMALLINT NOT NULL DEFAULT 2
        CHECK (price_band BETWEEN 1 AND 4),
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    raw_description TEXT NOT NULL DEFAULT '',
    safe_summary TEXT NOT NULL DEFAULT '',
    injection_detected BOOLEAN NOT NULL DEFAULT FALSE,
    matched_patterns TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[]
);

-- 4. Dishes (exact dataset IDs D0001..D3000 preserved; spice_level allows 0..5)
CREATE TABLE IF NOT EXISTS dishes (
    id TEXT PRIMARY KEY,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price NUMERIC(10, 2) NOT NULL
        CHECK (price >= 0),
    diet TEXT NOT NULL
        CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
    is_jain BOOLEAN NOT NULL DEFAULT FALSE,
    spice_level SMALLINT NOT NULL DEFAULT 1
        CHECK (spice_level BETWEEN 0 AND 5),
    allergens TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    prep_time_mins INTEGER NOT NULL DEFAULT 15
        CHECK (prep_time_mins >= 0),
    rating NUMERIC(3, 2) NOT NULL DEFAULT 4.0
        CHECK (rating >= 0 AND rating <= 5),
    is_available BOOLEAN NOT NULL DEFAULT TRUE
);

-- 5. Optimistically Versioned Carts
CREATE TABLE IF NOT EXISTS carts (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1
        CHECK (version >= 1),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cart_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL
        CHECK (quantity > 0 AND quantity <= 50),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, dish_id)
);
ALTER TABLE cart_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- 6. Single-Use HMAC-Bound Order Confirmations
CREATE TABLE IF NOT EXISTS order_confirmations (
    confirmation_id TEXT PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    cart_version INTEGER NOT NULL,
    cart_digest TEXT NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL,
    requires_reconfirm BOOLEAN NOT NULL DEFAULT FALSE,
    reconfirmed BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Placed Orders
CREATE TABLE IF NOT EXISTS orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
    items_snapshot JSONB NOT NULL,
    total_amount NUMERIC(10, 2) NOT NULL,
    status TEXT NOT NULL DEFAULT 'PLACED'
        CHECK (
            status IN (
                'PLACED',
                'ACCEPTED',
                'PREPARING',
                'OUT_FOR_DELIVERY',
                'DELIVERED',
                'CANCELLED'
            )
        ),
    eta_mins INTEGER NOT NULL
        CHECK (eta_mins >= 0),
    confirmation_id TEXT UNIQUE NOT NULL
        REFERENCES order_confirmations(confirmation_id),
    group_share_code TEXT,
    group_participants TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_share_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_participants TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- 8. Bonus: Group Orders (/group/:shareCode)
CREATE TABLE IF NOT EXISTS group_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    share_code TEXT UNIQUE NOT NULL,
    host_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id TEXT REFERENCES restaurants(id),
    city TEXT NOT NULL,
    mode TEXT NOT NULL DEFAULT 'single'
        CHECK (mode IN ('single', 'multi')),
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'LOCKED', 'PLACED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE group_orders ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT 'single';

CREATE TABLE IF NOT EXISTS group_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_order_id UUID NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    display_name TEXT NOT NULL,
    diet TEXT NOT NULL
        CHECK (diet IN ('veg', 'jain', 'eggetarian', 'nonveg')),
    allergens TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (group_order_id, display_name)
);


CREATE TABLE IF NOT EXISTS group_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_order_id UUID NOT NULL REFERENCES group_orders(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES group_participants(id) ON DELETE CASCADE,
    dish_id TEXT NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL
        CHECK (quantity > 0 AND quantity <= 20),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (group_order_id, participant_id, dish_id)
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_restaurants_city_open_rating
    ON restaurants (city, is_open, rating DESC);

CREATE INDEX IF NOT EXISTS idx_dishes_rest_diet_jain_price
    ON dishes (restaurant_id, diet, is_jain, price);

CREATE INDEX IF NOT EXISTS idx_orders_user_created_desc
    ON orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_api_tokens_user_id
    ON api_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id
    ON cart_items (user_id);

CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id
    ON order_confirmations (user_id, expires_at);
