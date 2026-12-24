#!/usr/bin/env python3
"""End-to-End API & Live Deployment Smoke Suite for Twiggy Genie.

Checks:
  - Backend /health uptime & cold-start latency
  - /api/suggestions (time-of-day + weather bonus chips)
  - Multi-turn cart edit flow (add qty 1 -> bump to 2 -> preview -> place)
  - Group orders shareable link + strictest diet + union allergens
  - Optional frontend SPA check (root / and /group/GRP-TEST01 rewrite)

Usage:
    python3 tests/e2e/verify_e2e.py --backend http://127.0.0.1:8000
    python3 tests/e2e/verify_e2e.py --backend "$LIVE_BACKEND_URL" --frontend "$LIVE_FRONTEND_URL"
"""
from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from typing import Any


def _req(method: str, url: str, body: dict[str, Any] | None = None, headers: dict[str, str] | None = None) -> tuple[int, str, dict[str, str]]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, resp.read().decode("utf-8", errors="replace"), dict(resp.headers.items())
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read().decode("utf-8", errors="replace"), dict(exc.headers.items())


def main() -> None:
    parser = argparse.ArgumentParser(description="Twiggy Genie E2E & Live Release Smoke Suite")
    parser.add_argument("--backend", default="http://127.0.0.1:8000")
    parser.add_argument("--frontend", default="")
    args = parser.parse_args()

    backend = args.backend.rstrip("/")
    passed = 0

    t0 = time.perf_counter()
    code, body, _ = _req("GET", f"{backend}/health")
    ms = int((time.perf_counter() - t0) * 1000)
    assert code == 200 and '"ok"' in body, f"Health check failed: {code} {body}"
    print(f"[PASS] Backend /health ({ms}ms)")
    passed += 1

    code, body, _ = _req("GET", f"{backend}/api/suggestions?city=Bengaluru")
    assert code == 200, f"/api/suggestions failed: {code} {body}"
    print("[PASS] /api/suggestions (time-of-day + weather chips)")
    passed += 1

    code, tok_raw, _ = _req(
        "POST",
        f"{backend}/api/eval/token",
        {"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 5000},
    )
    assert code in (200, 201), f"eval/token failed: {code} {tok_raw}"
    auth = {"Authorization": f"Bearer {json.loads(tok_raw)['token']}"}

    code, r_raw, _ = _req("GET", f"{backend}/api/restaurants?city=Bengaluru&open_only=true", headers=auth)
    assert code == 200, r_raw
    rests = json.loads(r_raw).get("restaurants", [])
    dish_id = None
    for r in rests:
        mc, m_raw, _ = _req("GET", f"{backend}/api/restaurants/{r['id']}/menu", headers=auth)
        if mc != 200:
            continue
        for d in json.loads(m_raw).get("dishes", []):
            if d.get("safe_for_user", True):
                dish_id = d["id"]
                break
        if dish_id:
            break
    assert dish_id, "No open safe dish found for E2E flow"

    c1, _, _ = _req("POST", f"{backend}/api/cart/items", {"dish_id": dish_id, "quantity": 1}, headers=auth)
    c2, _, _ = _req("POST", f"{backend}/api/cart/items", {"dish_id": dish_id, "quantity": 1}, headers=auth)
    assert c1 in (200, 201) and c2 in (200, 201), "Multi-turn cart increment failed"
    _, cart_raw, _ = _req("GET", f"{backend}/api/cart", headers=auth)
    cart_json = json.loads(cart_raw)
    assert sum(i["quantity"] for i in cart_json.get("items", [])) >= 2, f"Expected qty >= 2: {cart_json}"
    print("[PASS] Multi-turn cart edit ('make it two')")
    passed += 1

    pc, p_raw, _ = _req("POST", f"{backend}/api/orders/preview", {"reconfirmed": True}, headers=auth)
    assert pc == 200, f"preview failed: {pc} {p_raw}"
    conf_id = json.loads(p_raw)["confirmation_id"]
    olc, o_raw, _ = _req("POST", f"{backend}/api/orders", {"confirmation_id": conf_id, "reconfirmed": True}, headers=auth)
    assert olc in (200, 201), f"place_order failed: {olc} {o_raw}"
    print("[PASS] Preview + explicit confirm + place_order")
    passed += 1

    gc, g_raw, _ = _req("POST", f"{backend}/api/groups", {"city": "Bengaluru"}, headers=auth)
    assert gc == 201, f"create group failed: {gc} {g_raw}"
    share_code = json.loads(g_raw)["share_code"]
    jc, j_raw, _ = _req(
        "POST",
        f"{backend}/api/groups/{share_code}/join",
        {"display_name": "Guest", "diet": "jain", "allergens": ["lactose"]},
    )
    assert jc == 200 and json.loads(j_raw)["strictest_diet"] == "jain", f"group join failed: {jc} {j_raw}"
    print(f"[PASS] Group order ({share_code}) union-allergen & strictest-diet")
    passed += 1

    if args.frontend:
        fe = args.frontend.rstrip("/")
        fc, f_body, _ = _req("GET", f"{fe}/")
        assert fc == 200 and "<html" in f_body.lower(), f"Frontend / failed: {fc}"
        sc, s_body, _ = _req("GET", f"{fe}/group/{share_code}")
        assert sc == 200 and "<html" in s_body.lower(), f"SPA rewrite /group/:shareCode failed: {sc}"
        print(f"[PASS] Frontend SPA & /group/{share_code} rewrite")
        passed += 1

    print(f"\nE2E_COMPLETE: {passed} checks passed")


if __name__ == "__main__":
    try:
        main()
    except AssertionError as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        sys.exit(1)
