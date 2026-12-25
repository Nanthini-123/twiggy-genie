# Twiggy Genie — Coastal / Malabar Editorial Design System

A calm, high-contrast editorial food-commerce aesthetic inspired by printed coastal kitchen menus and crisp thermal order ledgers.

## 1. Hard Bans

- **No** purple, indigo, or cyan AI gradients.
- **No** neon glows, blurred radial blobs, or drop-shadow halos.
- **No** glassmorphism (`backdrop-blur`) SaaS clutter.
- **No** bubbly chatbot avatars or anthropomorphic mascots.
- **No** centered marketing hero bloat above the fold.
- **No** rows of 3 identical icon cards.

## 2. Color Tokens

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--bg-canvas` | `#F4F6F5` | Cool-ivory application background |
| `--bg-paper` | `#FFFFFF` | Cards, ledger surface, header, drawers |
| `--border-rule` | `#DCE2DF` | All `1px solid` structural rules & dividers |
| `--text-ink` | `#11181C` | Charcoal-slate primary text, headings, totals |
| `--text-muted` | `#526067` | Secondary metadata, cuisines, trace timestamps |
| `--accent-teal` | `#0F5C4D` | Cardamom-teal primary buttons, active states, links |
| `--semantic-safe` | `#1F6E54` | Sage badge for dishes passing diet & allergen firewall |
| `--semantic-amber` | `#B86B14` | Turmeric-amber warning for `> ₹2,000` reconfirmation & sanitized untrusted text |
| `--semantic-crimson` | `#9E1C2E` | Kokum-crimson badge for blocked allergens, diet traps, & closed restaurants |

All borders are crisp `1px solid #DCE2DF`; elevation relies on surface contrast (`#F4F6F5` vs `#FFFFFF`) and hairline rules rather than shadows.

## 3. Typography

| Role | Font Stack | Rules |
| :--- | :--- | :--- |
| Display & Headings | `Newsreader`, `Source Serif 4`, Georgia, serif | Restaurant names, dish titles, section headers, and ledger grand totals. Normal weight (`400`–`500`), tight tracking. |
| UI & Conversation | `Plus Jakarta Sans`, `Inter`, system-ui, sans-serif | Chat messages, labels, menu descriptions, buttons, and filter chips. High legibility, comfortable `1.5` line-height. |
| Metrics & IDs | `JetBrains Mono`, ui-monospace, SFMono-Regular, monospace | **Strictly** with `font-variant-numeric: tabular-nums` for `₹` prices, ETAs (`28m`), tool latencies (`42ms`), `cart_version`, and `confirmation_id`. |

## 4. Layout — Asymmetric 2-Pane Split

- **Header:** Single hairline-bordered strip (`#FFFFFF`, `border-b #DCE2DF`) containing the serif wordmark, active profile summary (`city · diet · allergens`), **Start Group Order**, and **Reset Profile**.
- **Desktop (`>= 1024px`, 12-column grid, `max-w-7xl`):**
  - **Left Pane (`lg:col-span-7`):** Genie conversation stream (plain bordered bubbles, zero avatars, compact inline tool-call traces in tabular mono with latency in `ms`), inline order/SSE lifecycle stepper (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`), and compact contextual suggestion strip + restaurant/menu browser.
  - **Right Pane (`lg:col-span-5`, sticky):** Receipt-style **Live Cart Ledger** on crisp `#FFFFFF` with `1px` rules, `cart_version` badge, line items with right-aligned tabular `₹` totals, HMAC `confirmation_id` box, explicit `> ₹2,000` turmeric-amber reconfirmation checkbox, and primary **Preview / Confirm & Place Order** action.
- **Mobile (`< 1024px`):** Single-column flow keeping the conversation and catalog primary, with a crisp bottom-anchored **Live Cart Ledger** summary bar that expands into a full-height white drawer with `1px` top border (no frosted blur).

## 5. Component & Motion Restraint

- **Status Indicators:** Single-word semantic labels (`Safe`, `Blocked`, `Closed`, `Sanitized`) with exact token colors and crisp hairline borders—never glowing pills.
- **Tool-Call Trace:** Subtle indented monospace line below assistant replies: `add_to_cart · 18ms (ok)` or `add_to_cart · 9ms (SAFETY_BLOCK)`.
- **Voice Controls:** Quiet outlined `Voice In` button using Web Speech API; no pulsing microphone rings.
- **Group Orders (`/group/:shareCode`):** Compact inline card showing share code, participant badges, strictest effective diet, and union-allergen list above the filtered menu.
