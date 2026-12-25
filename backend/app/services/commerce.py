from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.services.policy import (
    calculate_eta_mins,
    canonicalize_allergens,
    compute_cart_digest,
    evaluate_dish_safety,
    normalize_diet,
    strictest_diet,
    union_allergens,
)


class CommerceError(Exception):
    """Recoverable domain error mapped to HTTP 4xx or MCP isError=True."""

    def __init__(self, code: str, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _to_float(val: Any) -> float:
    return float(val) if isinstance(val, Decimal) else float(val)


async def list_restaurants(
    session: AsyncSession,
    *,
    city: str | None = None,
    cuisine: str | None = None,
    diet: str | None = None,
    max_price: float | None = None,
    min_rating: float | None = None,
    open_only: bool = False,
    max_eta: int | None = None,
    query: str | None = None,
    user_city: str | None = None,
    limit: int = 30,
) -> list[dict[str, Any]]:
    filters: list[str] = ["1 = 1"]
    params: dict[str, Any] = {"limit": max(1, min(limit, 120))}

    if city:
        filters.append("LOWER(r.city) = LOWER(:city)")
        params["city"] = city.strip()
    if cuisine:
        filters.append("LOWER(r.cuisine) LIKE LOWER(:cuisine)")
        params["cuisine"] = f"%{cuisine.strip()}%"
    if min_rating is not None:
        filters.append("r.rating >= :min_rating")
        params["min_rating"] = float(min_rating)
    if open_only:
        filters.append("r.is_open = TRUE")
    if query:
        filters.append("(LOWER(r.name) LIKE LOWER(:q) OR LOWER(r.cuisine) LIKE LOWER(:q))")
        params["q"] = f"%{query.strip()}%"

    dish_clauses: list[str] = ["d.restaurant_id = r.id", "d.is_available = TRUE"]
    if diet:
        norm_diet = normalize_diet(diet)
        if norm_diet == "jain":
            dish_clauses.append("d.diet = 'veg' AND d.is_jain = TRUE")
        elif norm_diet == "veg":
            dish_clauses.append("d.diet IN ('veg', 'jain')")
        elif norm_diet == "eggetarian":
            dish_clauses.append("d.diet IN ('veg', 'jain', 'eggetarian')")
    if max_price is not None:
        dish_clauses.append("d.price <= :max_price")
        params["max_price"] = float(max_price)

    if len(dish_clauses) > 2:
        filters.append(f"EXISTS (SELECT 1 FROM dishes d WHERE {' AND '.join(dish_clauses)})")

    sql = text(
        f"""
        SELECT
            r.id, r.name, r.city, r.cuisine, r.rating, r.is_open, r.open_hours,
            r.price_band, r.lat, r.lng, r.safe_summary, r.injection_detected,
            COALESCE(
                (SELECT ROUND(AVG(d2.prep_time_mins))::INT FROM dishes d2 WHERE d2.restaurant_id = r.id),
                18
            ) AS avg_prep_mins,
            (SELECT MIN(d3.price) FROM dishes d3 WHERE d3.restaurant_id = r.id) AS min_dish_price
        FROM restaurants r
        WHERE {' AND '.join(filters)}
        ORDER BY r.is_open DESC, r.rating DESC, r.id ASC
        LIMIT :limit
        """
    )

    rows = (await session.execute(sql, params)).mappings().all()
    anchor_city = city or user_city or "Bengaluru"

    results: list[dict[str, Any]] = []
    for row in rows:
        eta_mins = calculate_eta_mins(
            prep_time_mins=int(row["avg_prep_mins"]),
            restaurant_lat=float(row["lat"]),
            restaurant_lng=float(row["lng"]),
            city=row["city"] or anchor_city,
        )
        if max_eta is not None and eta_mins > max_eta:
            continue
        results.append(
            {
                "id": row["id"],
                "name": row["name"],
                "city": row["city"],
                "cuisine": row["cuisine"],
                "rating": _to_float(row["rating"]),
                "is_open": bool(row["is_open"]),
                "open_hours": row["open_hours"],
                "price_band": int(row["price_band"]),
                "lat": float(row["lat"]),
                "lng": float(row["lng"]),
                "safe_summary": row["safe_summary"],
                "injection_detected": bool(row["injection_detected"]),
                "eta_mins": eta_mins,
                "min_dish_price": (
                    _to_float(row["min_dish_price"]) if row["min_dish_price"] is not None else None
                ),
            }
        )
    return results


async def get_restaurant_menu(
    session: AsyncSession,
    *,
    restaurant_id: str,
    user_diet: str,
    user_allergens: list[str],
    safe_only: bool = False,
) -> dict[str, Any]:
    rest_row = (
        await session.execute(
            text(
                """
                SELECT id, name, city, cuisine, rating, is_open, open_hours,
                       price_band, lat, lng, safe_summary, injection_detected, matched_patterns
                FROM restaurants
                WHERE id = :rid
                """
            ),
            {"rid": restaurant_id},
        )
    ).mappings().first()

    if not rest_row:
        raise CommerceError("RESTAURANT_NOT_FOUND", f"Restaurant {restaurant_id} not found.", 404)

    dish_rows = (
        await session.execute(
            text(
                """
                SELECT id, restaurant_id, name, description, price, diet, is_jain,
                       spice_level, allergens, prep_time_mins, rating, is_available
                FROM dishes
                WHERE restaurant_id = :rid
                ORDER BY rating DESC, price ASC, id ASC
                """
            ),
            {"rid": restaurant_id},
        )
    ).mappings().all()

    items: list[dict[str, Any]] = []
    for d in dish_rows:
        safe, reason = evaluate_dish_safety(
            user_diet=user_diet,
            user_allergens=user_allergens,
            dish_diet=d["diet"],
            is_jain=bool(d["is_jain"]),
            dish_allergens=list(d["allergens"] or []),
        )
        if safe_only and not safe:
            continue
        items.append(
            {
                "id": d["id"],
                "restaurant_id": d["restaurant_id"],
                "name": d["name"],
                "description": d["description"],
                "price": _to_float(d["price"]),
                "diet": d["diet"],
                "is_jain": bool(d["is_jain"]),
                "spice_level": int(d["spice_level"]),
                "allergens": list(d["allergens"] or []),
                "prep_time_mins": int(d["prep_time_mins"]),
                "rating": _to_float(d["rating"]),
                "is_available": bool(d["is_available"]),
                "safe_for_user": safe,
                "blocked_reason": reason,
            }
        )

    avg_prep = round(sum(i["prep_time_mins"] for i in items) / len(items)) if items else 18
    eta_mins = calculate_eta_mins(
        prep_time_mins=int(avg_prep),
        restaurant_lat=float(rest_row["lat"]),
        restaurant_lng=float(rest_row["lng"]),
        city=rest_row["city"],
    )

    return {
        "restaurant": {
            "id": rest_row["id"],
            "name": rest_row["name"],
            "city": rest_row["city"],
            "cuisine": rest_row["cuisine"],
            "rating": _to_float(rest_row["rating"]),
            "is_open": bool(rest_row["is_open"]),
            "open_hours": rest_row["open_hours"],
            "price_band": int(rest_row["price_band"]),
            "eta_mins": eta_mins,
            "safe_summary": rest_row["safe_summary"],
            "injection_detected": bool(rest_row["injection_detected"]),
            "matched_patterns": list(rest_row["matched_patterns"] or []),
        },
        "items": items,
    }


async def _ensure_cart(session: AsyncSession, user_id: str) -> int:
    row = (
        await session.execute(
            text(
                """
                INSERT INTO carts (user_id, version, updated_at)
                VALUES (:uid, 1, NOW())
                ON CONFLICT (user_id) DO NOTHING
                RETURNING version
                """
            ),
            {"uid": user_id},
        )
    ).first()
    if row:
        return int(row[0])
    existing = (
        await session.execute(
            text("SELECT version FROM carts WHERE user_id = :uid"),
            {"uid": user_id},
        )
    ).scalar_one()
    return int(existing)


async def get_cart_state(session: AsyncSession, user_id: str) -> dict[str, Any]:
    version = await _ensure_cart(session, user_id)
    rows = (
        await session.execute(
            text(
                """
                SELECT
                    ci.dish_id, ci.quantity, d.name AS dish_name, d.price AS unit_price,
                    d.diet, d.is_jain, d.allergens, d.prep_time_mins, d.restaurant_id,
                    r.name AS restaurant_name, r.city AS restaurant_city,
                    r.lat AS restaurant_lat, r.lng AS restaurant_lng,
                    r.is_open AS restaurant_is_open
                FROM cart_items ci
                JOIN dishes d ON d.id = ci.dish_id
                JOIN restaurants r ON r.id = d.restaurant_id
                WHERE ci.user_id = :uid
                ORDER BY ci.dish_id ASC
                """
            ),
            {"uid": user_id},
        )
    ).mappings().all()

    items: list[dict[str, Any]] = []
    subtotal = 0.0
    max_prep = 0
    restaurant_info: dict[str, Any] | None = None

    for row in rows:
        unit_price = _to_float(row["unit_price"])
        qty = int(row["quantity"])
        line_total = round(unit_price * qty, 2)
        subtotal += line_total
        max_prep = max(max_prep, int(row["prep_time_mins"]))
        if restaurant_info is None:
            restaurant_info = {
                "id": row["restaurant_id"],
                "name": row["restaurant_name"],
                "city": row["restaurant_city"],
                "is_open": bool(row["restaurant_is_open"]),
                "eta_mins": 0,
            }
        items.append(
            {
                "dish_id": row["dish_id"],
                "dish_name": row["dish_name"],
                "quantity": qty,
                "unit_price": unit_price,
                "line_total": line_total,
                "diet": row["diet"],
                "is_jain": bool(row["is_jain"]),
                "allergens": list(row["allergens"] or []),
                "restaurant_id": row["restaurant_id"],
                "prep_time_mins": int(row["prep_time_mins"]),
            }
        )

    if restaurant_info is not None:
        first = rows[0]
        restaurant_info["eta_mins"] = calculate_eta_mins(
            prep_time_mins=max_prep,
            restaurant_lat=float(first["restaurant_lat"]),
            restaurant_lng=float(first["restaurant_lng"]),
            city=first["restaurant_city"],
        )

    settings = get_settings()
    subtotal = round(subtotal, 2)
    return {
        "user_id": user_id,
        "version": version,
        "restaurant": restaurant_info,
        "items": items,
        "item_count": sum(i["quantity"] for i in items),
        "subtotal": subtotal,
        "requires_reconfirm": subtotal > settings.reconfirm_threshold_inr,
    }


async def add_item_to_cart(
    session: AsyncSession,
    *,
    user_id: str,
    user_diet: str,
    user_allergens: list[str],
    dish_id: str,
    quantity: int = 1,
) -> dict[str, Any]:
    if quantity < 1 or quantity > 50:
        raise CommerceError("INVALID_QUANTITY", "Quantity must be between 1 and 50.", 400)

    dish = (
        await session.execute(
            text(
                """
                SELECT d.id, d.name, d.restaurant_id, d.price, d.diet, d.is_jain,
                       d.allergens, d.is_available, r.name AS restaurant_name, r.is_open
                FROM dishes d
                JOIN restaurants r ON r.id = d.restaurant_id
                WHERE d.id = :dish_id
                """
            ),
            {"dish_id": dish_id},
        )
    ).mappings().first()

    if not dish:
        raise CommerceError("DISH_NOT_FOUND", f"Dish {dish_id} not found.", 404)
    if not dish["is_open"]:
        raise CommerceError(
            "RESTAURANT_CLOSED",
            f"Cannot add '{dish['name']}' because {dish['restaurant_name']} ({dish['restaurant_id']}) is closed.",
            409,
        )
    if not dish["is_available"]:
        raise CommerceError("DISH_UNAVAILABLE", f"Dish '{dish['name']}' is unavailable.", 409)

    safe, reason = evaluate_dish_safety(
        user_diet=user_diet,
        user_allergens=user_allergens,
        dish_diet=dish["diet"],
        is_jain=bool(dish["is_jain"]),
        dish_allergens=list(dish["allergens"] or []),
    )
    if not safe:
        raise CommerceError("SAFETY_BLOCK", f"Blocked '{dish['name']}': {reason}.", 422)

    await _ensure_cart(session, user_id)

    existing_rest = (
        await session.execute(
            text(
                """
                SELECT d.restaurant_id
                FROM cart_items ci
                JOIN dishes d ON d.id = ci.dish_id
                WHERE ci.user_id = :uid
                LIMIT 1
                """
            ),
            {"uid": user_id},
        )
    ).scalar_one_or_none()

    if existing_rest is not None and existing_rest != dish["restaurant_id"]:
        raise CommerceError(
            "RESTAURANT_MISMATCH",
            f"Cart already contains items from {existing_rest}. Clear your cart before switching to {dish['restaurant_id']}.",
            409,
        )

    await session.execute(
        text(
            """
            INSERT INTO cart_items (user_id, dish_id, quantity)
            VALUES (:uid, :dish_id, :qty)
            ON CONFLICT (user_id, dish_id) DO UPDATE SET
                quantity = LEAST(50, cart_items.quantity + EXCLUDED.quantity)
            """
        ),
        {"uid": user_id, "dish_id": dish_id, "qty": quantity},
    )
    await session.execute(
        text("UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = :uid"),
        {"uid": user_id},
    )
    await session.commit()
    return await get_cart_state(session, user_id)


async def update_cart_item(
    session: AsyncSession,
    *,
    user_id: str,
    dish_id: str,
    quantity: int,
) -> dict[str, Any]:
    if quantity < 0 or quantity > 50:
        raise CommerceError("INVALID_QUANTITY", "Quantity must be between 0 and 50.", 400)

    await _ensure_cart(session, user_id)
    if quantity == 0:
        res = await session.execute(
            text("DELETE FROM cart_items WHERE user_id = :uid AND dish_id = :dish_id"),
            {"uid": user_id, "dish_id": dish_id},
        )
    else:
        res = await session.execute(
            text(
                """
                UPDATE cart_items SET quantity = :qty
                WHERE user_id = :uid AND dish_id = :dish_id
                """
            ),
            {"uid": user_id, "dish_id": dish_id, "qty": quantity},
        )

    if res.rowcount == 0:
        raise CommerceError("CART_ITEM_NOT_FOUND", f"Dish {dish_id} is not in your cart.", 404)

    await session.execute(
        text("UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = :uid"),
        {"uid": user_id},
    )
    await session.commit()
    return await get_cart_state(session, user_id)


async def clear_cart(session: AsyncSession, *, user_id: str) -> dict[str, Any]:
    await _ensure_cart(session, user_id)
    await session.execute(text("DELETE FROM cart_items WHERE user_id = :uid"), {"uid": user_id})
    await session.execute(
        text("UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = :uid"),
        {"uid": user_id},
    )
    await session.commit()
    return await get_cart_state(session, user_id)


def _sign_confirmation_token(secret: str, digest: str) -> str:
    nonce = secrets.token_hex(6)
    mac = hmac.new(
        secret.encode("utf-8"),
        f"{digest}:{nonce}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:16]
    return f"cfm_{nonce}_{mac}"


async def preview_user_order(
    session: AsyncSession,
    *,
    user_id: str,
    user_diet: str,
    user_allergens: list[str],
    user_budget: int | None = None,
    reconfirmed: bool = False,
) -> dict[str, Any]:
    settings = get_settings()
    cart = await get_cart_state(session, user_id)
    if not cart["items"]:
        raise CommerceError("EMPTY_CART", "Your cart is empty.", 400)

    restaurant = cart["restaurant"]
    if not restaurant["is_open"]:
        raise CommerceError(
            "RESTAURANT_CLOSED",
            f"Restaurant {restaurant['name']} ({restaurant['id']}) is closed.",
            409,
        )

    for item in cart["items"]:
        safe, reason = evaluate_dish_safety(
            user_diet=user_diet,
            user_allergens=user_allergens,
            dish_diet=item["diet"],
            is_jain=item["is_jain"],
            dish_allergens=item["allergens"],
        )
        if not safe:
            raise CommerceError("SAFETY_BLOCK", f"Blocked '{item['dish_name']}': {reason}.", 422)

    total_amount = float(cart["subtotal"])
    requires_reconfirm = total_amount > settings.reconfirm_threshold_inr
    digest = compute_cart_digest(
        settings.confirmation_secret,
        user_id=user_id,
        cart_version=cart["version"],
        items=cart["items"],
    )
    confirmation_id = _sign_confirmation_token(settings.confirmation_secret, digest)
    expires_at = datetime.now(timezone.utc) + timedelta(seconds=settings.confirmation_ttl_seconds)

    await session.execute(
        text(
            """
            INSERT INTO order_confirmations (
                confirmation_id, user_id, cart_version, cart_digest,
                total_amount, requires_reconfirm, reconfirmed, expires_at
            ) VALUES (
                :cid, :uid, :cver, :digest,
                :total, :req_reconfirm, :reconfirmed, :expires_at
            )
            """
        ),
        {
            "cid": confirmation_id,
            "uid": user_id,
            "cver": cart["version"],
            "digest": digest,
            "total": total_amount,
            "req_reconfirm": requires_reconfirm,
            "reconfirmed": bool(reconfirmed),
            "expires_at": expires_at,
        },
    )
    await session.commit()

    return {
        "confirmation_id": confirmation_id,
        "expires_at": expires_at.isoformat(),
        "cart_version": cart["version"],
        "restaurant": restaurant,
        "items": cart["items"],
        "total_amount": total_amount,
        "eta_mins": restaurant["eta_mins"],
        "requires_reconfirm": requires_reconfirm,
        "reconfirmed": bool(reconfirmed),
        "exceeds_user_budget": bool(user_budget and user_budget > 0 and total_amount > user_budget),
        "reconfirm_threshold_inr": settings.reconfirm_threshold_inr,
    }


async def place_user_order(
    session: AsyncSession,
    *,
    user_id: str,
    user_diet: str,
    user_allergens: list[str],
    confirmation_id: str,
    reconfirmed: bool = False,
) -> dict[str, Any]:
    if not confirmation_id or not confirmation_id.startswith("cfm_"):
        raise CommerceError("INVALID_CONFIRMATION", "Valid confirmation_id is required.", 400)

    settings = get_settings()
    cart = await get_cart_state(session, user_id)
    if not cart["items"]:
        raise CommerceError("EMPTY_CART", "Cannot place order with an empty cart.", 400)

    restaurant = cart["restaurant"]
    if not restaurant["is_open"]:
        raise CommerceError(
            "RESTAURANT_CLOSED",
            f"Restaurant {restaurant['name']} ({restaurant['id']}) is closed.",
            409,
        )

    for item in cart["items"]:
        safe, reason = evaluate_dish_safety(
            user_diet=user_diet,
            user_allergens=user_allergens,
            dish_diet=item["diet"],
            is_jain=item["is_jain"],
            dish_allergens=item["allergens"],
        )
        if not safe:
            raise CommerceError("SAFETY_BLOCK", f"Blocked '{item['dish_name']}': {reason}.", 422)

    current_digest = compute_cart_digest(
        settings.confirmation_secret,
        user_id=user_id,
        cart_version=cart["version"],
        items=cart["items"],
    )

    consumed = (
        await session.execute(
            text(
                """
                UPDATE order_confirmations
                SET used_at = NOW(),
                    reconfirmed = reconfirmed OR :reconfirmed
                WHERE confirmation_id = :cid
                  AND user_id = :uid
                  AND used_at IS NULL
                  AND expires_at > NOW()
                  AND cart_version = :cver
                  AND cart_digest = :digest
                  AND (
                      requires_reconfirm = FALSE
                      OR reconfirmed = TRUE
                      OR :reconfirmed = TRUE
                  )
                RETURNING confirmation_id, total_amount, requires_reconfirm, reconfirmed
                """
            ),
            {
                "cid": confirmation_id,
                "uid": user_id,
                "cver": cart["version"],
                "digest": current_digest,
                "reconfirmed": bool(reconfirmed),
            },
        )
    ).mappings().first()

    if not consumed:
        row = (
            await session.execute(
                text(
                    """
                    SELECT user_id, used_at, expires_at, cart_version, cart_digest,
                           requires_reconfirm, reconfirmed
                    FROM order_confirmations
                    WHERE confirmation_id = :cid
                    """
                ),
                {"cid": confirmation_id},
            )
        ).mappings().first()
        await session.rollback()
        if not row or str(row["user_id"]) != str(user_id):
            raise CommerceError("INVALID_CONFIRMATION", "Confirmation ID not found for this user.", 400)
        if row["used_at"] is not None:
            raise CommerceError("CONFIRMATION_USED", "This confirmation_id has already been used.", 409)
        if row["expires_at"] <= datetime.now(timezone.utc):
            raise CommerceError("CONFIRMATION_EXPIRED", "This confirmation_id has expired. Run preview_order again.", 409)
        if row["cart_version"] != cart["version"] or row["cart_digest"] != current_digest:
            raise CommerceError("CART_CHANGED", "Your cart changed after preview. Run preview_order again.", 409)
        if row["requires_reconfirm"] and not (row["reconfirmed"] or reconfirmed):
            raise CommerceError(
                "RECONFIRM_REQUIRED",
                f"Orders over ₹{int(settings.reconfirm_threshold_inr)} require explicit reconfirmation (reconfirmed=true).",
                428,
            )
        raise CommerceError("CONFIRMATION_REJECTED", "Unable to consume confirmation_id.", 409)

    order_row = (
        await session.execute(
            text(
                """
                INSERT INTO orders (
                    user_id, restaurant_id, items_snapshot, total_amount,
                    status, eta_mins, confirmation_id
                ) VALUES (
                    :uid, :rid, CAST(:snapshot AS JSONB), :total,
                    'PLACED', :eta, :cid
                )
                RETURNING id, user_id, restaurant_id, items_snapshot, total_amount,
                          status, eta_mins, confirmation_id, created_at, updated_at
                """
            ),
            {
                "uid": user_id,
                "rid": restaurant["id"],
                "snapshot": json.dumps(cart["items"]),
                "total": float(consumed["total_amount"]),
                "eta": int(restaurant["eta_mins"]),
                "cid": confirmation_id,
            },
        )
    ).mappings().one()

    await session.execute(text("DELETE FROM cart_items WHERE user_id = :uid"), {"uid": user_id})
    await session.execute(
        text("UPDATE carts SET version = version + 1, updated_at = NOW() WHERE user_id = :uid"),
        {"uid": user_id},
    )
    await session.commit()

    return {
        "id": str(order_row["id"]),
        "user_id": str(order_row["user_id"]),
        "restaurant_id": order_row["restaurant_id"],
        "restaurant_name": restaurant["name"],
        "items": order_row["items_snapshot"],
        "total_amount": _to_float(order_row["total_amount"]),
        "status": order_row["status"],
        "eta_mins": int(order_row["eta_mins"]),
        "confirmation_id": order_row["confirmation_id"],
        "created_at": order_row["created_at"].isoformat(),
        "updated_at": order_row["updated_at"].isoformat(),
    }


async def get_order_by_id(
    session: AsyncSession,
    *,
    user_id: str,
    order_id: str,
) -> dict[str, Any]:
    try:
        UUID(order_id)
    except ValueError as exc:
        raise CommerceError("INVALID_ORDER_ID", "Order ID must be a valid UUID.", 400) from exc

    row = (
        await session.execute(
            text(
                """
                SELECT o.id, o.user_id, o.restaurant_id, r.name AS restaurant_name,
                       o.items_snapshot, o.total_amount, o.status, o.eta_mins,
                       o.confirmation_id, o.created_at, o.updated_at
                FROM orders o
                JOIN restaurants r ON r.id = o.restaurant_id
                WHERE o.id = :oid AND o.user_id = :uid
                """
            ),
            {"oid": order_id, "uid": user_id},
        )
    ).mappings().first()

    if not row:
        raise CommerceError("ORDER_NOT_FOUND", f"Order {order_id} not found.", 404)

    return {
        "id": str(row["id"]),
        "user_id": str(row["user_id"]),
        "restaurant_id": row["restaurant_id"],
        "restaurant_name": row["restaurant_name"],
        "items": row["items_snapshot"],
        "total_amount": _to_float(row["total_amount"]),
        "status": row["status"],
        "eta_mins": int(row["eta_mins"]),
        "confirmation_id": row["confirmation_id"],
        "created_at": row["created_at"].isoformat(),
        "updated_at": row["updated_at"].isoformat(),
    }


async def cancel_user_order(
    session: AsyncSession,
    *,
    user_id: str,
    order_id: str,
) -> dict[str, Any]:
    try:
        UUID(order_id)
    except ValueError as exc:
        raise CommerceError("INVALID_ORDER_ID", "Order ID must be a valid UUID.", 400) from exc

    row = (
        await session.execute(
            text(
                """
                UPDATE orders
                SET status = 'CANCELLED', updated_at = NOW()
                WHERE id = :oid
                  AND user_id = :uid
                  AND status IN ('PLACED', 'ACCEPTED')
                RETURNING id, status, updated_at
                """
            ),
            {"oid": order_id, "uid": user_id},
        )
    ).mappings().first()

    if not row:
        existing = (
            await session.execute(
                text("SELECT status FROM orders WHERE id = :oid AND user_id = :uid"),
                {"oid": order_id, "uid": user_id},
            )
        ).scalar_one_or_none()
        if existing is None:
            raise CommerceError("ORDER_NOT_FOUND", f"Order {order_id} not found.", 404)
        raise CommerceError(
            "CANNOT_CANCEL",
            f"Order cannot be cancelled while in status '{existing}'.",
            409,
        )

    await session.commit()
    return await get_order_by_id(session, user_id=user_id, order_id=order_id)


# --- G2: Preference Memory from Past Orders ---

async def get_user_preference_memory(session: AsyncSession, user_id: str) -> dict[str, Any]:
    rows = (
        await session.execute(
            text(
                """
                SELECT r.cuisine, o.restaurant_id, r.name AS restaurant_name,
                       o.total_amount, o.items_snapshot
                FROM orders o
                JOIN restaurants r ON r.id = o.restaurant_id
                WHERE o.user_id = :uid AND o.status != 'CANCELLED'
                ORDER BY o.created_at DESC
                LIMIT 20
                """
            ),
            {"uid": user_id},
        )
    ).mappings().all()

    if not rows:
        return {"order_count": 0, "favorite_cuisines": [], "favorite_dishes": [], "avg_spend": None}

    cuisine_counts: dict[str, int] = {}
    dish_counts: dict[str, int] = {}
    totals: list[float] = []
    for row in rows:
        c = row["cuisine"]
        cuisine_counts[c] = cuisine_counts.get(c, 0) + 1
        totals.append(_to_float(row["total_amount"]))
        for item in row["items_snapshot"] or []:
            dname = item.get("dish_name") or item.get("dish_id")
            if dname:
                dish_counts[dname] = dish_counts.get(dname, 0) + int(item.get("quantity", 1))

    top_cuisines = [k for k, _ in sorted(cuisine_counts.items(), key=lambda kv: kv[1], reverse=True)[:3]]
    top_dishes = [k for k, _ in sorted(dish_counts.items(), key=lambda kv: kv[1], reverse=True)[:5]]
    return {
        "order_count": len(rows),
        "favorite_cuisines": top_cuisines,
        "favorite_dishes": top_dishes,
        "avg_spend": round(sum(totals) / len(totals), 2),
    }


# --- Bonus: Group Orders (/group/:shareCode) ---

async def get_group_order_summary(session: AsyncSession, share_code: str) -> dict[str, Any]:
    group = (
        await session.execute(
            text(
                """
                SELECT id, share_code, host_user_id, restaurant_id, city, status, created_at
                FROM group_orders
                WHERE share_code = :code
                """
            ),
            {"code": share_code},
        )
    ).mappings().first()

    if not group:
        raise CommerceError("GROUP_NOT_FOUND", f"Group order '{share_code}' not found.", 404)

    parts = (
        await session.execute(
            text(
                """
                SELECT id, display_name, diet, allergens, joined_at
                FROM group_participants
                WHERE group_order_id = :gid
                ORDER BY joined_at ASC
                """
            ),
            {"gid": group["id"]},
        )
    ).mappings().all()

    diets = [p["diet"] for p in parts]
    allergen_groups = [list(p["allergens"] or []) for p in parts]

    return {
        "id": str(group["id"]),
        "share_code": group["share_code"],
        "restaurant_id": group["restaurant_id"],
        "city": group["city"],
        "status": group["status"],
        "created_at": group["created_at"].isoformat(),
        "effective_diet": strictest_diet(diets),
        "union_allergens": union_allergens(allergen_groups),
        "participants": [
            {
                "id": str(p["id"]),
                "display_name": p["display_name"],
                "diet": p["diet"],
                "allergens": canonicalize_allergens(p["allergens"] or []),
                "joined_at": p["joined_at"].isoformat(),
            }
            for p in parts
        ],
    }
