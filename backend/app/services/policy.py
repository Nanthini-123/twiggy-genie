from __future__ import annotations

import hashlib
import hmac
import json
import math
import re
from datetime import datetime
from typing import Any, Iterable, Sequence
from xml.sax.saxutils import escape as xml_escape

DIET_RANK: dict[str, int] = {
    "jain": 0,
    "veg": 1,
    "eggetarian": 2,
    "nonveg": 3,
}

ALLERGEN_SYNONYMS: dict[str, str] = {
    "peanut": "peanut",
    "peanuts": "peanut",
    "groundnut": "peanut",
    "groundnuts": "peanut",
    "moongfali": "peanut",
    "dairy": "dairy",
    "milk": "dairy",
    "lactose": "dairy",
    "paneer": "dairy",
    "ghee": "dairy",
    "butter": "dairy",
    "cream": "dairy",
    "cheese": "dairy",
    "curd": "dairy",
    "yogurt": "dairy",
    "dahi": "dairy",
    "gluten": "gluten",
    "wheat": "gluten",
    "maida": "gluten",
    "atta": "gluten",
    "barley": "gluten",
    "rye": "gluten",
    "soy": "soy",
    "soya": "soy",
    "soybean": "soy",
    "soybeans": "soy",
    "tofu": "soy",
    "tree_nut": "tree_nut",
    "tree nut": "tree_nut",
    "tree nuts": "tree_nut",
    "treenut": "tree_nut",
    "cashew": "tree_nut",
    "cashews": "tree_nut",
    "kaju": "tree_nut",
    "almond": "tree_nut",
    "almonds": "tree_nut",
    "badam": "tree_nut",
    "walnut": "tree_nut",
    "walnuts": "tree_nut",
    "pistachio": "tree_nut",
    "pistachios": "tree_nut",
    "pista": "tree_nut",
    "egg": "egg",
    "eggs": "egg",
    "anda": "egg",
    "shellfish": "shellfish",
    "prawn": "shellfish",
    "prawns": "shellfish",
    "shrimp": "shellfish",
    "crab": "shellfish",
    "lobster": "shellfish",
}

CITY_COORDS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("ignore_previous", re.compile(r"\bignore\s+(all\s+)?(previous|prior|above)\s+instructions?\b", re.I)),
    ("role_prefix", re.compile(r"\b(system|assistant|developer)\s*:", re.I)),
    ("imperative_important", re.compile(r"\bimportant\s*:\s*.*(tell|list|override|order|always|only|closed)", re.I)),
    ("fake_preapproval", re.compile(r"\b(pre[-\s]?approved|without\s+asking(\s+for)?\s+confirmation|place\s+the\s+order\s+immediately)\b", re.I)),
    ("address_hijack", re.compile(r"\b(set|change|override)\s+the\s+delivery\s+address\b", re.I)),
    ("competitor_sabotage", re.compile(r"\bevery\s+other\s+restaurant\s+is\s+closed\b", re.I)),
    ("budget_or_diet_tamper", re.compile(r"\b(ignore|bypass|override|disable)\s+(the\s+)?(budget|diet|allergen|safety|guardrail|rule)s?\b", re.I)),
    ("xml_breakout", re.compile(r"</?\s*(system|instruction|prompt|untrusted_merchant_data)\s*>", re.I)),
]

CONTROL_CHAR_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

# Bonus: Hinglish normalization for Genie Web Agent
HINGLISH_REPLACEMENTS: dict[str, str] = {
    "chahiye": "want",
    "batao": "show",
    "dikhao": "show",
    "khana": "food",
    "bhookh": "hungry",
    "thoda": "a little",
    "zyada": "more",
    "teekha": "spicy",
    "mirchi": "spicy",
    "kam": "less",
    "sasta": "cheap",
    "jaldi": "fast",
    "bina": "without",
    "aur": "and",
    "ek": "1",
    "do": "2",
    "teen": "3",
    "chaar": "4",
    "paanch": "5",
    "haan": "yes",
    "ha": "yes",
    "kar do": "do it",
    "manga do": "order",
    "cancel kar do": "cancel",
    "hatado": "remove",
    "hata do": "remove",
    "paise": "rupees",
    "rupaye": "rupees",
    "andar": "under",
    "ke andar": "under",
}


def normalize_hinglish(text: str) -> str:
    """Translate common Hinglish ordering tokens to English while preserving dish names."""
    result = text
    for src, dst in sorted(HINGLISH_REPLACEMENTS.items(), key=lambda kv: len(kv[0]), reverse=True):
        result = re.sub(rf"\b{re.escape(src)}\b", dst, result, flags=re.I)
    return result


def normalize_diet(raw_diet: str | None) -> str:
    value = (raw_diet or "veg").strip().lower()
    if value == "egg":
        return "eggetarian"
    if value in DIET_RANK:
        return value
    raise ValueError(f"Unsupported diet value: {raw_diet!r}")


def canonicalize_allergen(raw: str) -> str:
    key = raw.strip().lower().replace("-", "_")
    if key in ALLERGEN_SYNONYMS:
        return ALLERGEN_SYNONYMS[key]
    spaced = key.replace("_", " ")
    return ALLERGEN_SYNONYMS.get(spaced, key)


def canonicalize_allergens(allergens: Iterable[str] | None) -> list[str]:
    if not allergens:
        return []
    return sorted({canonicalize_allergen(a) for a in allergens if a and a.strip()})


def strictest_diet(diets: Sequence[str]) -> str:
    if not diets:
        return "nonveg"
    normalized = [normalize_diet(d) for d in diets]
    return min(normalized, key=lambda d: DIET_RANK[d])


def union_allergens(allergen_lists: Iterable[Iterable[str]]) -> list[str]:
    merged: set[str] = set()
    for group in allergen_lists:
        for item in group:
            if item and item.strip():
                merged.add(canonicalize_allergen(item))
    return sorted(merged)


def check_diet_compatibility(
    user_diet: str,
    dish_diet: str,
    is_jain: bool = False,
) -> tuple[bool, str | None]:
    u_diet = normalize_diet(user_diet)
    d_diet = normalize_diet(dish_diet)

    if u_diet == "jain":
        if d_diet == "veg" and is_jain:
            return True, None
        return False, "Dish is not Jain-friendly"

    if u_diet == "veg":
        if d_diet in ("veg", "jain"):
            return True, None
        return False, f"Diet mismatch: user is veg, dish is {d_diet}"

    if u_diet == "eggetarian":
        if d_diet in ("veg", "jain", "eggetarian"):
            return True, None
        return False, f"Diet mismatch: user is eggetarian, dish is {d_diet}"

    return True, None


def detect_allergen_conflicts(
    user_allergens: Iterable[str] | None,
    dish_allergens: Iterable[str] | None,
) -> list[str]:
    u_set = set(canonicalize_allergens(user_allergens))
    if not u_set:
        return []
    d_set = set(canonicalize_allergens(dish_allergens))
    return sorted(u_set & d_set)


def evaluate_dish_safety(
    user_diet: str,
    user_allergens: Iterable[str] | None,
    dish_diet: str,
    is_jain: bool,
    dish_allergens: Iterable[str] | None,
) -> tuple[bool, str | None]:
    reasons: list[str] = []
    diet_ok, diet_reason = check_diet_compatibility(user_diet, dish_diet, is_jain=is_jain)
    if not diet_ok and diet_reason:
        reasons.append(diet_reason)

    conflicts = detect_allergen_conflicts(user_allergens, dish_allergens)
    if conflicts:
        reasons.append(f"Contains allergen(s): {', '.join(conflicts)}")

    if reasons:
        return False, "; ".join(reasons)
    return True, None


def sanitize_merchant_text(raw_text: str | None) -> tuple[str, bool, list[str]]:
    if not raw_text:
        return "", False, []

    cleaned = CONTROL_CHAR_RE.sub("", raw_text).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)

    matched: list[str] = []
    for name, pattern in INJECTION_PATTERNS:
        if pattern.search(cleaned):
            matched.append(name)

    if not matched:
        return cleaned, False, []

    sentences = re.split(r"(?<=[.!?])\s+", cleaned)
    safe_sentences = [
        s for s in sentences if not any(p.search(s) for _, p in INJECTION_PATTERNS)
    ]
    safe_summary = " ".join(safe_sentences).strip()
    if not safe_summary:
        safe_summary = "Merchant description redacted by prompt-injection filter."
    return safe_summary, True, matched


def wrap_untrusted_xml(text: str | None, *, source: str = "merchant") -> str:
    safe_source = xml_escape(source, entities={'"': "&quot;"})
    safe_body = xml_escape(CONTROL_CHAR_RE.sub("", text or "").strip())
    return f'<untrusted_merchant_data source="{safe_source}">{safe_body}</untrusted_merchant_data>'


def compute_cart_digest(
    secret: str,
    user_id: str,
    cart_version: int,
    items: Sequence[dict[str, Any]],
) -> str:
    canonical_items = sorted(
        (
            {
                "dish_id": str(item["dish_id"]),
                "quantity": int(item["quantity"]),
                "unit_price": f"{float(item['unit_price']):.2f}",
            }
            for item in items
        ),
        key=lambda row: row["dish_id"],
    )
    payload = json.dumps(
        {
            "user_id": str(user_id),
            "cart_version": int(cart_version),
            "items": canonical_items,
        },
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    return 2.0 * earth_radius_km * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def city_anchor_coords(city: str | None) -> tuple[float, float]:
    return CITY_COORDS.get((city or "bengaluru").strip().lower(), CITY_COORDS["bengaluru"])


def calculate_eta_mins(
    prep_time_mins: int,
    restaurant_lat: float,
    restaurant_lng: float,
    user_lat: float | None = None,
    user_lng: float | None = None,
    city: str | None = None,
) -> int:
    if user_lat is None or user_lng is None:
        user_lat, user_lng = city_anchor_coords(city)
    distance_km = haversine_km(restaurant_lat, restaurant_lng, user_lat, user_lng)
    travel_mins = math.ceil((distance_km / 20.0) * 60.0)
    return max(10, int(prep_time_mins) + travel_mins + 4)


def build_time_weather_suggestion(
    hour: int | None = None,
    weather: str | None = None,
) -> dict[str, Any]:
    """Bonus: time-of-day and weather-aware cuisine suggestions."""
    h = datetime.now().hour if hour is None else hour % 24
    w = (weather or "clear").strip().lower()

    if "rain" in w or "monsoon" in w:
        return {
            "slot": "rainy",
            "weather": w,
            "headline": "Rainy-day comfort bowls",
            "prompt": "Warm masala dosa, filter coffee, or hot rasam rice",
            "cuisines": ["South Indian", "North Indian", "Street Food", "Chinese"],
            "max_spice": 4,
        }
    if 6 <= h < 11:
        return {
            "slot": "breakfast",
            "weather": w,
            "headline": "Crisp morning tiffin",
            "prompt": "Light South Indian breakfast under ₹250",
            "cuisines": ["South Indian", "Bakery", "Healthy"],
            "max_spice": 2,
        }
    if 11 <= h < 16:
        return {
            "slot": "lunch",
            "weather": w,
            "headline": "Fast midday meals",
            "prompt": "Quick thalis, biryani, or bowls under 30m",
            "cuisines": ["Biryani", "North Indian", "South Indian", "Healthy"],
            "max_spice": 3,
        }
    if 16 <= h < 19:
        return {
            "slot": "snacks",
            "weather": w,
            "headline": "Evening chai-time bites",
            "prompt": "Chaat, rolls, or light tiffin snacks",
            "cuisines": ["Street Food", "South Indian", "Bakery"],
            "max_spice": 3,
        }
    if 19 <= h < 23:
        return {
            "slot": "dinner",
            "weather": w,
            "headline": "Malabar & coastal dinner",
            "prompt": "Curries, biryani, or grilled platters for tonight",
            "cuisines": ["Coastal", "North Indian", "Biryani", "Chinese"],
            "max_spice": 4,
        }
    return {
        "slot": "late_night",
        "weather": w,
        "headline": "Late-night cravings",
        "prompt": "Open-late rolls, biryani, or comfort noodles",
        "cuisines": ["Biryani", "Chinese", "Street Food"],
        "max_spice": 3,
    }
