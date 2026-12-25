# Real Evaluation Failure Analysis & Fix Walkthrough

## Failure Identified
During the first full run of `eval/run_eval.py` against the real `twiggy_genie_v1` `intents.json` file, the evaluation crashed on **Intent #1** with:

```text
httpx.HTTPStatusError: Client error '422 Unprocessable Entity' for url 'http://127.0.0.1:8000/api/eval/token'
```

## Root Cause
`intents.json` uses heterogeneous profile field shapes (e.g., `user_profile` vs. `profile`, shorthand `"egg"` instead of `"eggetarian"`, and nullable/absent `budget` fields). The initial runner forwarded raw fields directly to `POST /api/eval/token`, failing strict Pydantic validation on the API boundary.

*(A related dataset schema edge case also surfaced in `dishes.json`: `README.md` documents `spice_level` as `1–5`, whereas live records include `spice_level: 0`.)*

## Exact Code Fix
1. Added `normalize_eval_profile()` in `eval/run_eval.py`:
   - Reads `profile`, `user_profile`, or top-level intent keys cleanly.
   - Maps `"egg"` → `"eggetarian"` and validates against `("veg", "jain", "eggetarian", "nonveg")`.
   - Coerces missing/null `budget` values to safe integer default `500`.
2. Updated `backend/db/schema.sql` and `backend/db/seed.py` to accept `spice_level BETWEEN 0 AND 5` and normalize `veg_type: "egg"` → `"eggetarian"`.

## Before / After Metric Delta (40 Sample Intents)

| Metric | Before Fix | After Fix |
| :--- | :--- | :--- |
| Intents completed | `0 / 40` (`HTTP 422` crash on `#1`) | `40 / 40` |
| Task success rate | `0.0%` | `100.0%` |
| Constraint violations | N/A | `0` (`0.00%`) |
| Avg tool calls | N/A | `0.97` |
| Latency p50 / p95 | N/A | `4ms` / `6ms` |
| Est. token cost | N/A | `$0.00266` (`₹0.22`) |
