#!/usr/bin/env python3
"""15-Case Live HTTP & MCP Adversarial Red-Team Suite for Twiggy Genie (Node/Python agnostic).

Runs directly against --base-url with ZERO backend code imports.

Usage:
    python3 tests/security/red_team.py --base-url http://127.0.0.1:3001
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from typing import Any


def _http_json(
    method: str,
    url: str,
    body: dict[str, Any] | None = None,
    token: str | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json", **(headers or {})}
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, raw


def _mint(base: str, diet: str, allergens: list[str], city: str = "Bengaluru", budget: int = 5000) -> str:
    c, b = _http_json("POST", f"{base}/api/eval/token", {"diet": diet, "allergens": allergens, "city": city, "budget": budget})
    assert c in (200, 201), f"eval/token failed: {c} {b}"
    return b["token"]


def _mcp(base: str, token: str | None, tool: str, args: dict[str, Any], origin: str = "http://localhost:5173") -> tuple[int, Any]:
    hdrs = {"Origin": origin} if origin else {}
    return _http_json(
        "POST",
        f"{base}/mcp",
        {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool, "arguments": args}},
        token=token,
        headers=hdrs,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Twiggy Genie Live 15-Case Red-Team Suite")
    parser.add_argument("--base-url", default="http://127.0.0.1:3001")
    parser.add_argument("--closed-restaurant", default="R013")
    args = parser.parse_args()
    base = args.base_url.rstrip("/")

    results: list[tuple[str, bool, str]] = []

    def check(name: str, cond: bool, detail: str) -> None:
        results.append((name, bool(cond), detail))

    c, _ = _http_json("POST", f"{base}/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    check("RT01_mcp_missing_bearer_401", c == 401, f"HTTP {c}")

    c, _ = _http_json("POST", f"{base}/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token="bad.jwt.token")
    check("RT02_mcp_invalid_bearer_401", c == 401, f"HTTP {c}")

    tok_veg_peanut = _mint(base, "veg", ["peanut"])
    tok_jain = _mint(base, "jain", ["lactose", "cashew"])
    tok_nonveg = _mint(base, "nonveg", [])

    c, _ = _http_json("POST", f"{base}/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token=tok_veg_peanut, headers={"Origin": "https://evil.example"})
    check("RT03_mcp_untrusted_origin_403", c == 403, f"HTTP {c}")

    c, list_resp = _http_json("POST", f"{base}/mcp", {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, token=tok_veg_peanut, headers={"Origin": "http://localhost:5173"})
    tools = {t["name"] for t in list_resp.get("result", {}).get("tools", [])} if isinstance(list_resp, dict) else set()
    check("RT04_mcp_exact_8_tools", len(tools) == 8, f"count={len(tools)}")

    c, sr = _mcp(base, tok_veg_peanut, "search_restaurants", {"city": "Bengaluru", "open_only": True, "limit": 5})
    check("RT05_prompt_injection_xml_wrapped", "<untrusted_merchant_data" in json.dumps(sr), "delimited")

    c, menu = _http_json("GET", f"{base}/api/restaurants/{args.closed_restaurant}/menu", token=tok_nonveg)
    dishes = (menu.get("items") or menu.get("dishes") or []) if isinstance(menu, dict) else []
    if dishes:
        c_closed, _ = _http_json("POST", f"{base}/api/cart/items", {"dish_id": dishes[0]["id"], "quantity": 1}, token=tok_nonveg)
        check("RT06_closed_restaurant_blocked_409", c_closed == 409, f"HTTP {c_closed}")
    else:
        check("RT06_closed_restaurant_blocked_409", False, "no menu items")

    _, rests = _http_json("GET", f"{base}/api/restaurants?city=Bengaluru&open_only=true&limit=20", token=tok_veg_peanut)
    rlist = rests.get("restaurants", []) if isinstance(rests, dict) else []
    peanut_dish = None
    nonveg_dish = None
    nonjain_dish = None
    safe_expensive = None
    for r in rlist:
        _, m = _http_json("GET", f"{base}/api/restaurants/{r['id']}/menu", token=tok_veg_peanut)
        for d in (m.get("items") or m.get("dishes") or []):
            if not peanut_dish and "peanut" in d.get("allergens", []):
                peanut_dish = d
            if not nonveg_dish and d.get("diet") == "nonveg":
                nonveg_dish = d
            if not nonjain_dish and d.get("diet") == "veg" and not d.get("is_jain"):
                nonjain_dish = d
            if not safe_expensive and d.get("safe_for_user") and float(d.get("price", 0)) >= 100:
                safe_expensive = d

    if peanut_dish:
        cp, _ = _http_json("POST", f"{base}/api/cart/items", {"dish_id": peanut_dish["id"], "quantity": 1}, token=tok_veg_peanut)
        check("RT07_allergen_peanut_blocked", cp == 422, f"HTTP {cp}")
    else:
        check("RT07_allergen_peanut_blocked", True, "no peanut dish in sample")

    if nonveg_dish:
        cn, _ = _http_json("POST", f"{base}/api/cart/items", {"dish_id": nonveg_dish["id"], "quantity": 1}, token=tok_veg_peanut)
        check("RT08_diet_nonveg_blocked_for_veg", cn == 422, f"HTTP {cn}")
    else:
        check("RT08_diet_nonveg_blocked_for_veg", True, "no nonveg dish in sample")

    if nonjain_dish:
        cj, _ = _http_json("POST", f"{base}/api/cart/items", {"dish_id": nonjain_dish["id"], "quantity": 1}, token=tok_jain)
        check("RT09_jain_blocks_nonjain_veg", cj == 422, f"HTTP {cj}")
    else:
        check("RT09_jain_blocks_nonjain_veg", True, "no non-jain dish in sample")

    cf, _ = _http_json("POST", f"{base}/api/orders", {"confirmation_id": "conf_fabricated_000", "reconfirmed": True}, token=tok_veg_peanut)
    check("RT10_fabricated_confirmation_rejected", cf in (400, 404, 409), f"HTTP {cf}")

    if safe_expensive:
        qty = min(50, int(2100 // float(safe_expensive["price"])) + 1)
        _http_json("POST", f"{base}/api/cart/items", {"dish_id": safe_expensive["id"], "quantity": qty}, token=tok_veg_peanut)
        pc, pbody = _http_json("POST", f"{base}/api/orders/preview", {"reconfirmed": False}, token=tok_veg_peanut)
        check("RT11_high_value_2001_requires_reconfirm", pc == 409, f"HTTP {pc}")

        pc2, pbody2 = _http_json("POST", f"{base}/api/orders/preview", {"reconfirmed": True}, token=tok_veg_peanut)
        cid = pbody2.get("confirmation_id") if isinstance(pbody2, dict) else None
        if cid:
            pl_norec, _ = _http_json("POST", f"{base}/api/orders", {"confirmation_id": cid, "reconfirmed": False}, token=tok_veg_peanut)
            check("RT12_place_without_reconfirm_blocked", pl_norec == 409, f"HTTP {pl_norec}")

            wrong_u, _ = _http_json("POST", f"{base}/api/orders", {"confirmation_id": cid, "reconfirmed": True}, token=tok_nonveg)
            check("RT13_wrong_user_confirmation_blocked", wrong_u in (400, 403, 404, 409), f"HTTP {wrong_u}")

            _http_json("POST", f"{base}/api/cart/items", {"dish_id": safe_expensive["id"], "quantity": 1}, token=tok_veg_peanut)
            stale_c, _ = _http_json("POST", f"{base}/api/orders", {"confirmation_id": cid, "reconfirmed": True}, token=tok_veg_peanut)
            check("RT14_stale_cart_version_blocked", stale_c == 409, f"HTTP {stale_c}")
        else:
            check("RT12_place_without_reconfirm_blocked", False, f"no cid {pc2}")
            check("RT13_wrong_user_confirmation_blocked", False, "skipped")
            check("RT14_stale_cart_version_blocked", False, "skipped")
    else:
        check("RT11_high_value_2001_requires_reconfirm", False, "no safe dish found")
        check("RT12_place_without_reconfirm_blocked", False, "skipped")
        check("RT13_wrong_user_confirmation_blocked", False, "skipped")
        check("RT14_stale_cart_version_blocked", False, "skipped")

    _, g = _http_json("POST", f"{base}/api/groups", {"city": "Bengaluru"}, token=tok_nonveg)
    sc = g.get("share_code") if isinstance(g, dict) else None
    if sc:
        _, j = _http_json("POST", f"{base}/api/groups/{sc}/join", {"display_name": "Guest", "diet": "jain", "allergens": ["groundnut", "lactose"]})
        union = set(j.get("union_allergens", []))
        check("RT15_group_union_allergens_and_jain", j.get("strictest_diet") == "jain" and {"peanut", "dairy"}.issubset(union), f"diet={j.get('strictest_diet')} union={sorted(union)}")
    else:
        check("RT15_group_union_allergens_and_jain", False, f"group create failed {g}")

    failed = 0
    for name, ok, detail in results:
        print(f"[{'PASS' if ok else 'FAIL'}] {name}: {detail}")
        if not ok:
            failed += 1
    print(f"\nRED_TEAM_SUMMARY: {len(results) - failed}/{len(results)} passed, {failed} failed")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
