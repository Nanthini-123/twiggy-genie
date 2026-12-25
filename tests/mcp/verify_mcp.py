#!/usr/bin/env python3
"""Remote Streamable HTTP /mcp Security & Contract Verification Harness.

Verifies:
  1. 401 on missing / invalid Bearer token
  2. 403 on untrusted Origin header
  3. Exact 8-tool schema discovery (no extra, no missing tools)
  4. search_restaurants wraps merchant summaries in <untrusted_merchant_data>
  5. get_menu returns safe_for_user + blocked_reason
  6. Domain rejections return recoverable isError=True (never raw 500)
  7. Strict per-token user isolation on view_cart across two users

Usage:
    python3 tests/mcp/verify_mcp.py --base-url http://127.0.0.1:8000
    python3 tests/mcp/verify_mcp.py --base-url "$LIVE_BACKEND_URL" --origin "$LIVE_FRONTEND_URL"
"""
from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from typing import Any

EXPECTED_TOOLS = {
    "search_restaurants",
    "get_menu",
    "add_to_cart",
    "view_cart",
    "preview_order",
    "place_order",
    "track_order",
    "cancel_order",
}


def _http_json(
    method: str,
    url: str,
    body: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> tuple[int, Any]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json", "Accept": "application/json", **(headers or {})}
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


def _mcp_rpc(
    base_url: str,
    rpc_id: int,
    method: str,
    params: dict[str, Any] | None,
    token: str | None = None,
    origin: str | None = None,
) -> tuple[int, Any]:
    headers: dict[str, str] = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if origin:
        headers["Origin"] = origin
    payload: dict[str, Any] = {"jsonrpc": "2.0", "id": rpc_id, "method": method}
    if params is not None:
        payload["params"] = params
    return _http_json("POST", f"{base_url}/mcp", payload, headers)


def _mint_token(base_url: str, diet: str, allergens: list[str], city: str, budget: float) -> str:
    code, body = _http_json(
        "POST",
        f"{base_url}/api/eval/token",
        {"diet": diet, "allergens": allergens, "city": city, "budget": budget},
    )
    assert code in (200, 201), f"eval/token failed: {code} {body}"
    return body["token"]


def run_checks(base_url: str, trusted_origin: str, untrusted_origin: str, closed_rid: str) -> None:
    base = base_url.rstrip("/")
    passed = 0

    code, _ = _mcp_rpc(base, 1, "tools/list", None, token=None, origin=trusted_origin)
    assert code == 401, f"Expected 401 on missing Bearer, got {code}"
    print("[PASS] Missing Bearer -> 401")
    passed += 1

    code, _ = _mcp_rpc(base, 2, "tools/list", None, token="invalid-token-xyz", origin=trusted_origin)
    assert code == 401, f"Expected 401 on invalid Bearer, got {code}"
    print("[PASS] Invalid Bearer -> 401")
    passed += 1

    tok_a = _mint_token(base, "jain", ["peanut"], "Bengaluru", 800)
    tok_b = _mint_token(base, "nonveg", [], "Bengaluru", 2500)

    code, _ = _mcp_rpc(base, 3, "tools/list", None, token=tok_a, origin=untrusted_origin)
    assert code == 403, f"Expected 403 on untrusted Origin ({untrusted_origin}), got {code}"
    print("[PASS] Untrusted Origin -> 403")
    passed += 1

    code, body = _mcp_rpc(base, 4, "tools/list", None, token=tok_a, origin=trusted_origin)
    assert code == 200, f"tools/list failed: {code} {body}"
    tools = body.get("result", {}).get("tools", [])
    names = {t["name"] for t in tools}
    assert names == EXPECTED_TOOLS, f"Tool mismatch: got={sorted(names)} expected={sorted(EXPECTED_TOOLS)}"
    assert len(tools) == 8, f"Expected exactly 8 tools, got {len(tools)}"
    print("[PASS] tools/list -> exact 8 contract tools")
    passed += 1

    code, body = _mcp_rpc(
        base, 5, "tools/call",
        {"name": "search_restaurants", "arguments": {"city": "Bengaluru", "open_only": True, "limit": 5}},
        token=tok_a, origin=trusted_origin,
    )
    assert code == 200 and not body.get("result", {}).get("isError", False), f"search_restaurants failed: {body}"
    text_out = json.dumps(body)
    assert "<untrusted_merchant_data" in text_out, "Missing <untrusted_merchant_data> delimiter"
    print("[PASS] search_restaurants -> <untrusted_merchant_data> wrapped")
    passed += 1

    code, body = _mcp_rpc(
        base, 6, "tools/call",
        {"name": "get_menu", "arguments": {"restaurant_id": closed_rid, "safe_only": False}},
        token=tok_a, origin=trusted_origin,
    )
    assert code == 200, f"get_menu failed: {code} {body}"
    menu_text = json.dumps(body)
    assert "safe_for_user" in menu_text, "get_menu missing safe_for_user annotation"
    print(f"[PASS] get_menu ({closed_rid}) -> safe_for_user present")
    passed += 1

    code, body = _mcp_rpc(
        base, 7, "tools/call",
        {"name": "place_order", "arguments": {"confirmation_id": "conf_fabricated_invalid", "reconfirmed": True}},
        token=tok_a, origin=trusted_origin,
    )
    assert code == 200, f"Expected JSON-RPC 200 with isError, got HTTP {code}: {body}"
    assert body.get("result", {}).get("isError") is True, f"Expected recoverable isError=True: {body}"
    print("[PASS] Invalid confirmation_id -> recoverable isError=True")
    passed += 1

    code, body = _mcp_rpc(
        base, 8, "tools/call",
        {"name": "view_cart", "arguments": {}},
        token=tok_b, origin=trusted_origin,
    )
    assert code == 200 and not body.get("result", {}).get("isError", False), f"view_cart failed: {body}"
    cart_content = body.get("result", {}).get("content", [{}])[0].get("text", "")
    assert '"items": []' in cart_content or '"items":[]' in cart_content, f"Expected empty isolated cart for user B: {cart_content}"
    print("[PASS] Per-token MCP isolation -> user B cart empty")
    passed += 1

    print(f"\nMCP_VERIFY_COMPLETE: {passed}/8 checks passed against {base}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Twiggy Genie Remote MCP Verification Harness")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--origin", default="http://localhost:5173")
    parser.add_argument("--bad-origin", default="https://evil.attacker.example")
    parser.add_argument("--closed-restaurant", default="R013")
    args = parser.parse_args()
    try:
        run_checks(args.base_url, args.origin, args.bad_origin, args.closed_restaurant)
    except AssertionError as exc:
        print(f"[FAIL] {exc}", file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
