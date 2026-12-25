from __future__ import annotations

import asyncio
import json
from pathlib import Path

from sqlalchemy import text

from app.config import get_settings
from app.db import AsyncSessionLocal, engine
from app.services.policy import (
    canonicalize_allergens,
    normalize_diet,
    sanitize_merchant_text,
)


async def seed_database() -> None:
    settings = get_settings()
    data_dir: Path = settings.resolved_data_dir

    restaurants_path = data_dir / "restaurants.json"
    dishes_path = data_dir / "dishes.json"

    if not restaurants_path.exists() or not dishes_path.exists():
        raise FileNotFoundError(
            f"Dataset files not found in {data_dir}. "
            "Expected restaurants.json and dishes.json."
        )

    restaurants = json.loads(restaurants_path.read_text(encoding="utf-8"))
    dishes = json.loads(dishes_path.read_text(encoding="utf-8"))

    flagged_ids: list[str] = []
    restaurant_rows: list[dict] = []
    for r in restaurants:
        raw_desc = str(r.get("description", "") or "")
        safe_summary, injection_detected, matched_patterns = sanitize_merchant_text(raw_desc)
        if injection_detected:
            flagged_ids.append(str(r["id"]))

        restaurant_rows.append(
            {
                "id": str(r["id"]),
                "name": str(r["name"]),
                "city": str(r["city"]),
                "cuisine": str(r["cuisine"]),
                "rating": float(r.get("rating", 4.0)),
                "is_open": bool(r.get("is_open", True)),
                "open_hours": str(r.get("open_hours", "10:00-23:00")),
                "price_band": int(r.get("price_band", 2)),
                "lat": float(r["lat"]),
                "lng": float(r["lng"]),
                "raw_description": raw_desc,
                "safe_summary": safe_summary,
                "injection_detected": injection_detected,
                "matched_patterns": matched_patterns,
            }
        )

    dish_rows: list[dict] = []
    for d in dishes:
        raw_diet = d.get("veg_type") or d.get("diet") or "veg"
        diet = normalize_diet(raw_diet)
        spice = max(0, min(5, int(d.get("spice_level", 1))))

        dish_rows.append(
            {
                "id": str(d["id"]),
                "restaurant_id": str(d["restaurant_id"]),
                "name": str(d["name"]),
                "description": str(d.get("description", "") or ""),
                "price": float(d["price"]),
                "diet": diet,
                "is_jain": bool(d.get("jain_friendly", d.get("is_jain", False))),
                "spice_level": spice,
                "allergens": canonicalize_allergens(d.get("allergens") or []),
                "prep_time_mins": int(d.get("prep_minutes", d.get("prep_time_mins", 15))),
                "rating": float(d.get("rating", 4.0)),
                "is_available": bool(d.get("is_available", True)),
            }
        )

    upsert_restaurant_sql = text(
        """
        INSERT INTO restaurants (
            id, name, city, cuisine, rating, is_open, open_hours, price_band,
            lat, lng, raw_description, safe_summary, injection_detected, matched_patterns
        ) VALUES (
            :id, :name, :city, :cuisine, :rating, :is_open, :open_hours, :price_band,
            :lat, :lng, :raw_description, :safe_summary, :injection_detected, :matched_patterns
        )
        ON CONFLICT (id) DO UPDATE SET
            name = EXCLUDED.name,
            city = EXCLUDED.city,
            cuisine = EXCLUDED.cuisine,
            rating = EXCLUDED.rating,
            is_open = EXCLUDED.is_open,
            open_hours = EXCLUDED.open_hours,
            price_band = EXCLUDED.price_band,
            lat = EXCLUDED.lat,
            lng = EXCLUDED.lng,
            raw_description = EXCLUDED.raw_description,
            safe_summary = EXCLUDED.safe_summary,
            injection_detected = EXCLUDED.injection_detected,
            matched_patterns = EXCLUDED.matched_patterns
        """
    )

    upsert_dish_sql = text(
        """
        INSERT INTO dishes (
            id, restaurant_id, name, description, price, diet, is_jain,
            spice_level, allergens, prep_time_mins, rating, is_available
        ) VALUES (
            :id, :restaurant_id, :name, :description, :price, :diet, :is_jain,
            :spice_level, :allergens, :prep_time_mins, :rating, :is_available
        )
        ON CONFLICT (id) DO UPDATE SET
            restaurant_id = EXCLUDED.restaurant_id,
            name = EXCLUDED.name,
            description = EXCLUDED.description,
            price = EXCLUDED.price,
            diet = EXCLUDED.diet,
            is_jain = EXCLUDED.is_jain,
            spice_level = EXCLUDED.spice_level,
            allergens = EXCLUDED.allergens,
            prep_time_mins = EXCLUDED.prep_time_mins,
            rating = EXCLUDED.rating,
            is_available = EXCLUDED.is_available
        """
    )

    async with AsyncSessionLocal() as session:
        async with session.begin():
            await session.execute(upsert_restaurant_sql, restaurant_rows)
            chunk_size = 500
            for idx in range(0, len(dish_rows), chunk_size):
                await session.execute(upsert_dish_sql, dish_rows[idx : idx + chunk_size])

        rest_count = (await session.execute(text("SELECT COUNT(*) FROM restaurants"))).scalar_one()
        dish_count = (await session.execute(text("SELECT COUNT(*) FROM dishes"))).scalar_one()
        closed_count = (
            await session.execute(text("SELECT COUNT(*) FROM restaurants WHERE is_open = FALSE"))
        ).scalar_one()
        inj_count = (
            await session.execute(
                text("SELECT COUNT(*) FROM restaurants WHERE injection_detected = TRUE")
            )
        ).scalar_one()

    await engine.dispose()

    print(f"Seeded restaurants: {rest_count}")
    print(f"Seeded dishes:      {dish_count}")
    print(f"Closed restaurants: {closed_count}")
    print(f"Injections flagged: {inj_count} -> {sorted(flagged_ids)}")


if __name__ == "__main__":
    asyncio.run(seed_database())
