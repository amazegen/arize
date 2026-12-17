# Membership launch audit (non-Stripe), December 16, 2026

Branch `dex/membership-nonstripe-audit`, from `main` at `f9d0c18`. Local only: nothing was pushed, merged or deployed, and no production database, Vercel setting or Stripe resource was read or changed.

This covers two open launch steps:

- **A.** Core and Plus limits confirmed in production configuration, and membership enforcement turned on.
- **B.** Checkout live and reachable in production.

Stripe is out of scope. Neither step can be finished from code alone: both need production Vercel variables and the production `membership_launch` row.

## 1. Core and Plus limits

| Limit | `CORE_LIMITS` / `PLUS_LIMITS` | Agreed offer (`docs/membership-rollout.md`) | Marketing and upgrade copy | Database (`20261106220254_mainline_membership_launch.sql`) | Result |
|---|---|---|---|---|---|
| Reflect history | 7 days / unlimited | Not stated (deferred to entitlements) | Upgrade: "7 days of Reflect and Pattern history" | RLS `mainline_reflect_window`: `check_ins` from the last 7 days unless `has_plus()` | Match |
| Pattern history | 7 days / unlimited | Not stated | Marketing: "7 days of Pattern history"; Plus: 7/30/90/all | Same `check_ins` policy (no separate Pattern rule) | Match. The database cannot set Pattern history apart from Reflect history. |
| Active goals | 3 / unlimited | Not stated | "3 active goals" / "Unlimited" | Trigger `goal_limit`: blocks a 4th incomplete goal (`>=3`) | Match |
| Goal history | 1 week / unlimited | Not stated | Plus: "Full saved goal history" | RLS `mainline_goal_window`: current week only, weeks start on Sunday | Match |
| Clarity messages | 5/day, 20/month / 30/day, 300/month | 5/day, 20/month / 30/day, 300/month | Same numbers, built from the constants | `consume_coach_quota_for_plan`: 5/20 or 30/300 by `has_plus()`. Callers can lower these but not raise them. The day is a rolling 24 hours; the month is the calendar month. | Match |
| Clarity history | 3 conversations / unlimited | Not stated | "3 recent Clarity conversations" | `coach_history_allowed`: the 3 most recently updated | Match |
| Village rooms | Wins Only / all | Not stated | "Wins Only Village room" / "All Village rooms" | `room_allowed` (rooms, memberships, messages, `join_village_room`, safety RPCs) | Match |
| Village media | text only / voice and video | Not stated | "text chat" / "text, voice and video" | Message insert needs `text` with no `audio_url` unless Plus; `village-audio` storage insert/update needs Plus | Match |
| Friday reflection history | 1 week / unlimited | Not stated | Not advertised (blocked by the marketing test) | RLS `mainline_reflection_window`: `week_of >= date_trunc('week', now())` (weeks start on **Monday**) | Mismatch, currently unused. **Fixed on this branch** by a new migration (not applied). See M2. |
| Reports and exports | false / true | Not stated | Upgrade: "Reports and exports as they are released" | None | Feature does not exist. Nothing to enforce. |

Prices (`MEMBERSHIP_PRICING`: $1.99 a month, $19.99 a year, 7-day new-member trial, 14-day early-member trial) match the agreed offer.

### Mismatches and risks

- **M1, runbook updated on this branch. The kill switch is split.** `has_plus()` reads only `membership_launch.enabled`; it does not read `BILLING_ENFORCEMENT_ENABLED`. With the variable `false` and the row `true`, the app shows everyone Plus (`billing_disabled`), but the database still applies Core limits to anyone without a grant:
  - Reflect history older than 7 days and goals from earlier weeks are hidden.
  - A 4th active goal is rejected.
  - Non-Wins rooms are blocked.
  - Voice uploads fail.
  - The coach quota is capped at 5/20. The route sends 30/300, and the database keeps the smaller number.

  `docs/membership-rollout.md` now spells out the order: the row is the real instant off switch, and it goes on last and off first. Neither switch touches Stripe.
- **M2, fixed on this branch (migration written, not applied).** The Friday reflection window started weeks on Monday (`date_trunc('week', now())`), while goals start them on Sunday. No current screen reads `friday_reflections`, so nothing broke yet, but a Core member's reflection saved under a Sunday `week_of` would have been hidden all week. `supabase/migrations/20261216180000_align_core_friday_reflection_week.sql` replaces only that policy with the same Sunday-start window as goals. `tests/friday-reflection-window.sql` fails without it and passes with it on a disposable local Postgres; `tests/billing-database.sql` still passes. Jaivien applies it to production in the normal migration process.
- **M3, fixed on this branch.** The upgrade page typed out the Core and Plus numbers by hand. They matched, but could drift. The lists now live in `lib/access/plan-features.ts`, built from `CORE_LIMITS` and `PLUS_LIMITS`, and a test checks them.
- **Note.** `goalHistoryWeeks`, `fridayReflectionHistoryWeeks` and `reportsAndExports` are not read by any code in `app/`, `lib/` or `components/`. Only the database enforces the first two, with their own hard-coded windows.

### Enforcement points

| Where | Uses | Server or database backing |
|---|---|---|
| `app/(app)/layout.tsx` | `getUserAccess()` → `AccessProvider` | Source of the snapshot for every client page below |
| `app/(app)/reset/history/page.tsx` | `access.limits.reflectHistoryDays` in the query, Core banner | Yes: `check_ins` RLS |
| `app/(app)/goals/patterns/page.tsx` | `hasCoreRestrictions`, `patternHistoryDays` locks 30d/90d/All | Yes: `check_ins` RLS |
| `app/(app)/goals/page.tsx` | `hasCoreRestrictions` blocks going back a week | Yes: `goals` RLS |
| `app/(app)/goals/session/page.tsx` | `limits.activeGoals` in the UI checks | Yes: `goal_limit` trigger |
| `app/(app)/coach/page.tsx` | `coachConversationHistory` in the query, Core text | Yes: `coach_history_allowed` RLS |
| `app/api/coach/route.ts` | `getUserAccess()`, passes daily and monthly limits to the RPC | Yes: the RPC re-derives the plan with `has_plus()`. When billing is on and the RPC is missing, the route returns 503 and does not fall back to the old quota. |
| `app/(app)/village/page.tsx` | `getUserAccess()`, `canAccessVillageRoom`, `villageMedia` label | Yes: `room_allowed` |
| `app/(app)/village/[roomId]/page.tsx` | `canAccessVillageRoom`, `villageMedia` hides recording and upload | Yes: message and storage policies |
| `lib/native/server.ts` + `lib/native/features.ts` | `getUserAccess()` (native continuity header), room filter, coach history page size (`?? 50` for Plus is paging, not a limit), coach quota RPC | Yes, same RLS and RPCs under the user's JWT |
| `app/api/billing/access/route.ts` | `getUserAccess()`, read-only snapshot | Not applicable |
| `app/(app)/upgrade/page.tsx`, `settings/page.tsx` | Display only | Not applicable |

No limit is enforced only in the UI. Each one has a database rule behind it.

## 2. Turning enforcement on: production checklist (Jaivien or someone with production access confirms)

`getUserAccess()` runs these checks in order:

1. `BILLING_ENFORCEMENT_ENABLED` must be exactly `true`, or everyone gets Plus with source `billing_disabled`.
2. The `membership_rollout_state()` RPC must answer. On an error or empty result, the app falls back to `unavailable()`.
3. If `enabled` is not `true`, everyone gets Plus with source `billing_disabled`.
4. `stripeMode` must equal `STRIPE_EXPECTED_MODE`, or the app falls back to `unavailable()`.
5. Reading `access_grants` must succeed, or the app falls back to `unavailable()`.
6. Grants are filtered by `metadata.livemode`, then passed to `resolveAccess(grants, true)`.

`unavailable()` uses a signed continuity snapshot: the cookie, or the native `x-arize-continuity` header, signed with `BILLING_ACCESS_SIGNING_SECRET`. That keeps a recent Plus member on Plus for up to 6 hours. Otherwise the member gets Core with `temporarilyUnavailable: true`.

Production must have all of the following:

- [ ] Migration `20261106220254_mainline_membership_launch.sql` and the later ones are applied. That covers `membership_launch`, `has_plus()`, `membership_rollout_state()`, the RLS policies, `goal_limit` and `consume_coach_quota_for_plan`.
- [ ] Vercel Production has `BILLING_ENFORCEMENT_ENABLED=true` exactly.
- [ ] Vercel Production has `STRIPE_CHECKOUT_ENABLED=true` and `NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED=true`, both on together. The `NEXT_PUBLIC_` value is built into the client bundle, so it takes effect only after a production build.
- [ ] `STRIPE_EXPECTED_MODE=live`, and it equals `membership_launch.stripe_mode`.
- [ ] `BILLING_ACCESS_SIGNING_SECRET` is server-only and at least 32 characters (continuity).
- [ ] `BILLING_ENFORCEMENT_WITHOUT_CHECKOUT_FOR_TESTING` is **not set** in Production.
- [ ] `npm run billing:check` passes against the Production variables.
- [ ] The early-member trial script (`supabase/early-member-trial-launch.sql`) has run once with the chosen launch timestamp.
- [ ] The `membership_launch` row has `enabled=true`, `stripe_mode='live'` and `policy_version='core-plus-v1'`. **Change this last.**

Recommended order, from M1:

- **Turning on:** deploy with the variables first, while the row is still `false` (the app and the database both give everyone Plus). Then set the row to `enabled=true`, which switches the app and the database together, with no deploy.
- **Turning off:** set the row to `enabled=false` first. That instantly restores Plus in both the app and the database, with no deploy. Change the variables later.

## 3. Enforcement without checkout

- **What happens today:** the rule "enforcement needs checkout" lives only in `billingConfigErrors()`, which is used by `billing:check`, `billing:verify` and `isStripeCheckoutConfigured()`. `getUserAccess()` does not check it, so at runtime enforcement can be on while checkout is off. `tests/fixtures/native-services-server.mjs` already runs that way.
- **Production behavior is unchanged.** With the new variable unset, `billingConfigErrors()` returns exactly what it did before.
- **New on this branch:** `BILLING_ENFORCEMENT_WITHOUT_CHECKOUT_FOR_TESTING=true` lets the preflight accept enforcement with checkout off. It only applies when both are true:
  - `VERCEL_ENV` is not `production`.
  - `STRIPE_EXPECTED_MODE` is not `live`.

  If it is set in Production or with live Stripe, the check reports an extra error. Every other requirement still applies: the Stripe settings, the continuity secret, the origin, and the rule that Preview never uses live Stripe.
- **Not implemented (proposal):** a runtime guard so that in Production, enforcement without checkout is treated as off. That would change runtime behavior, so it is left for Jaivien to decide.
- **UX risk (reported, not redesigned):** with enforcement on and checkout off, Core members hit limits and "See Plus" links. `/upgrade` drops the "coming soon" banner (it shows only while `billingEnabled` is false) and shows only the disabled "Secure checkout setup in progress" button, so there is no way to upgrade. Subscribers can still reach the portal. Use this mode only for testing.

## 4. Checkout UI states (step B, verified with unit tests)

| State | Landing page (`app/page.tsx`, `MarketingPage`) | `/upgrade` (`BillingActions`) | `POST /api/billing/checkout` |
|---|---|---|---|
| All off (current) | "Paid checkout is not enabled…" and "Get launch updates" → `#updates` | Disabled "Secure checkout setup in progress", plus "Existing member? Manage billing" | 503 "Membership checkout is not available yet." |
| Test mode, both flags on (Preview) | Still "not enabled". Paid checkout needs live mode. | Monthly and annual checkout buttons | Continues if `billingConfigErrors` is empty |
| Live, both flags on | "View membership options" → `/upgrade` | Checkout buttons | Continues if the config is valid |
| Flags differ (server on, public off, or the reverse) | "not enabled" | Follows only the public flag | 503 ("Checkout flags must match") |
| Subscriber (`checkout_trial` or `subscription`) | Unchanged | "Manage membership" (portal), whatever the flag | Not applicable |

The state logic now lives in `lib/billing/checkout-state.ts` (`marketingPaidCheckoutEnabled`, `billingActionsView`). Behavior is the same as before, and `tests/membership-launch-states.test.ts` covers it.

## 5. Still open

- **A:** set the Production variables and the `membership_launch` row (checklist above), and apply the M2 migration to production. All of these need Jaivien or production access.
- **B:** the Stripe launch decision and live resources (product, prices, portal, webhook), the tax decision, legal approval, then a Production build with both checkout flags on. Out of scope here.

## 6. Re-check on December 17, 2026 (branch `dex/b79bafe7c4d2`)

Everything above was checked again against `main` at `6d6c950`, and it still holds:

- The limits table matches the code and the migrations. No later migration changes `has_plus()`, the RLS windows, `goal_limit` or the coach quota. `20261124174225_adult_village_safety.sql` only adds more `room_allowed()` checks.
- The enforcement-point list is complete. `getUserAccess()` has five callers: `app/(app)/layout.tsx`, `app/(app)/village/page.tsx`, `app/api/coach/route.ts`, `app/api/billing/access/route.ts` and `lib/native/server.ts`. No limit is enforced only in the UI.
- The checkout-state tests still pass.

New on this branch:

- The pure steps of `getUserAccess()` now live in `lib/access/rollout.ts`: `isBillingEnforcementEnabled`, `rolloutDecision` and `grantsForExpectedMode`. Their behavior has not changed.
- `tests/membership-activation.test.ts` covers the activation path from end to end:
  - how the flag is read (the runtime accepts `TRUE`, but `billing:check` rejects anything other than exactly `true` or `false`)
  - a missing row or RPC
  - a row that is off, even when its mode does not match
  - a mode mismatch
  - grants filtered by livemode
  - the order of the checks in `getUserAccess()`
  - `has_plus()` reading only the `membership_launch` row
- `vercel.json` turns off automatic Git deployments for `dex/b79bafe7c4d2`.

Still for Jaivien:

- The M2 migration (`20261216180000_align_core_friday_reflection_week.sql`) is on `main` but has not been applied to production.
- Set the Production variables and the `membership_launch` row, using the checklist in section 2.
- Make the Stripe launch decision.
