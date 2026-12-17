import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { billingConfigErrors, enforcementWithoutCheckoutAllowed, ENFORCEMENT_WITHOUT_CHECKOUT_FLAG } from '../lib/billing/config.ts'
import { billingActionsView, marketingPaidCheckoutEnabled } from '../lib/billing/checkout-state.ts'
import { CORE_LIMITS, PLUS_LIMITS, resolveAccess } from '../lib/access/entitlements.ts'
import { CORE_FEATURES, PLUS_FEATURES } from '../lib/access/plan-features.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const COUPLING = 'Membership enforcement requires available checkout'

// Fictional, shape-valid values only. None of these is a real key or account.
const synthetic = {
  STRIPE_EXPECTED_MODE: 'test',
  ARIZE_STRIPE_SECRET_KEY: 'rk_test_fictional_local_only',
  STRIPE_EXPECTED_ACCOUNT_ID: 'acct_fictional',
  STRIPE_PRICE_MONTHLY: 'price_fictional_monthly',
  STRIPE_PRICE_ANNUAL: 'price_fictional_annual',
  STRIPE_PORTAL_CONFIGURATION_ID: 'bpc_fictional',
  STRIPE_WEBHOOK_SECRET: 'whsec_fictional',
  SUPABASE_SERVICE_ROLE_KEY: 'fictional-service-role',
  BILLING_ACCESS_SIGNING_SECRET: 'fictional-continuity-secret-at-least-32-characters',
  NEXT_PUBLIC_APP_URL: 'http://127.0.0.1:3000',
}
const flags = (enforce: boolean, checkout: boolean, publicCheckout = checkout) => ({
  BILLING_ENFORCEMENT_ENABLED: String(enforce),
  STRIPE_CHECKOUT_ENABLED: String(checkout),
  NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED: String(publicCheckout),
})

test('default launch state (everything off) passes the gate without any Stripe settings', () => {
  assert.deepEqual(billingConfigErrors(flags(false, false)), [])
})

test('enforcement without checkout is still rejected by default', () => {
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(true, false) }).includes(COUPLING))
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(true, false), VERCEL_ENV: 'preview' }).includes(COUPLING))
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(true, false), [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'false' }).includes(COUPLING))
})

test('testing opt-in allows enforcement without checkout locally and in Preview test mode only', () => {
  const optIn = { ...synthetic, ...flags(true, false), [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'true' }
  assert.deepEqual(billingConfigErrors(optIn), [])
  assert.deepEqual(billingConfigErrors({ ...optIn, VERCEL_ENV: 'preview' }), [])
  assert.equal(enforcementWithoutCheckoutAllowed(optIn), true)
})

test('testing opt-in is refused in Production and with live Stripe', () => {
  const optIn = { ...synthetic, ...flags(true, false), [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'true' }
  const production = billingConfigErrors({ ...optIn, VERCEL_ENV: 'production' })
  assert.ok(production.includes(COUPLING))
  assert.ok(production.some(error => error.includes('remove it from Production')))
  const live = billingConfigErrors({ ...optIn, STRIPE_EXPECTED_MODE: 'live', ARIZE_STRIPE_SECRET_KEY: 'rk_live_fictional' })
  assert.ok(live.includes(COUPLING))
  assert.ok(live.some(error => error.includes('never be combined with live Stripe')))
  // Even with checkout on, the flag may not sit in Production configuration.
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(true, true), [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'true', VERCEL_ENV: 'production' })
    .some(error => error.includes('remove it from Production')))
  assert.ok(billingConfigErrors({ ...optIn, [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'yes' })
    .some(error => error.includes('must be exactly true or false when set')))
})

test('testing opt-in does not relax any Stripe, continuity or origin requirement', () => {
  const optIn = { ...flags(true, false), [ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]: 'true' }
  const errors = billingConfigErrors(optIn)
  assert.ok(!errors.includes(COUPLING))
  for (const expected of ['STRIPE_EXPECTED_MODE must be test or live', 'Use a mode-matched restricted Stripe key',
    'STRIPE_WEBHOOK_SECRET is missing or invalid', 'SUPABASE_SERVICE_ROLE_KEY is required']) assert.ok(errors.includes(expected), expected)
  assert.ok(errors.some(error => error.startsWith('Membership continuity needs')))
})

test('checkout route gate: mismatched flags and live Preview are rejected; a complete test configuration passes', () => {
  assert.deepEqual(billingConfigErrors({ ...synthetic, ...flags(false, true) }), [])
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(false, true, false) }).includes('Checkout flags must match'))
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(false, false, true) }).includes('Checkout flags must match'))
  assert.ok(billingConfigErrors({ ...synthetic, ...flags(true, true), VERCEL_ENV: 'preview', STRIPE_EXPECTED_MODE: 'live', ARIZE_STRIPE_SECRET_KEY: 'rk_live_fictional' })
    .includes('Preview deployments must never use live Stripe'))
  const route = read('app/api/billing/checkout/route.ts')
  assert.match(route, /if \(!isStripeCheckoutConfigured\(\)\) return reply\(\{ error: 'Membership checkout is not available yet\.' \}, 503\)/)
  assert.ok(route.indexOf('isStripeCheckoutConfigured()') < route.indexOf('getStripe()'))
  assert.match(read('lib/billing/stripe.ts'), /isStripeCheckoutEnabled\(\) && billingConfigErrors\(process\.env\)\.length === 0/)
})

test('landing page advertises paid checkout only for live mode with both checkout flags on', () => {
  assert.equal(marketingPaidCheckoutEnabled({ ...flags(false, false) }), false)
  assert.equal(marketingPaidCheckoutEnabled({ STRIPE_EXPECTED_MODE: 'test', ...flags(true, true) }), false)
  assert.equal(marketingPaidCheckoutEnabled({ STRIPE_EXPECTED_MODE: 'live', ...flags(true, true, false) }), false)
  assert.equal(marketingPaidCheckoutEnabled({ STRIPE_EXPECTED_MODE: 'live', ...flags(true, false, true) }), false)
  assert.equal(marketingPaidCheckoutEnabled({ STRIPE_EXPECTED_MODE: 'live', ...flags(true, true) }), true)
  assert.equal(marketingPaidCheckoutEnabled({ STRIPE_EXPECTED_MODE: 'live', STRIPE_CHECKOUT_ENABLED: 'TRUE', NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED: 'true' }), false)
  assert.match(read('app/page.tsx'), /paidCheckoutEnabled=\{marketingPaidCheckoutEnabled\(process\.env\)\}/)
  const page = read('components/marketing/MarketingPage.tsx')
  assert.match(page, /\{!paidCheckoutEnabled && <p className=\{styles\.launchNotice\}>Paid checkout is not enabled on this site\./)
  assert.match(page, /paidCheckoutEnabled\?'View membership options':'Get launch updates'/)
  assert.match(page, /paidCheckoutEnabled\?'\/upgrade':'#updates'/)
})

test('membership page shows setup text, checkout or portal by checkout flag and subscription', () => {
  for (const source of ['billing_disabled', 'core', 'early_member_trial', 'admin'] as const) {
    assert.equal(billingActionsView(false, { source }), 'setup_in_progress')
    assert.equal(billingActionsView(true, { source }), 'checkout')
  }
  for (const source of ['checkout_trial', 'subscription'] as const) {
    assert.equal(billingActionsView(false, { source }), 'manage')
    assert.equal(billingActionsView(true, { source }), 'manage')
  }
  const actions = read('components/billing/BillingActions.tsx')
  assert.match(actions, /billingActionsView\(process\.env\.NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED === 'true', access\)/)
  assert.match(actions, /if \(view === 'setup_in_progress'\)[\s\S]*Secure checkout setup in progress[\s\S]*Existing member\? Manage billing/)
})

test('enforcement with checkout off leaves Core members limited with no upgrade path (known UX risk)', () => {
  const core = resolveAccess([], true)
  assert.equal(core.plan, 'core')
  assert.deepEqual(core.limits, CORE_LIMITS)
  assert.equal(billingActionsView(false, core), 'setup_in_progress')
})

test('membership-page plan copy is built from the enforced limits', () => {
  assert.equal(CORE_LIMITS.reflectHistoryDays, CORE_LIMITS.patternHistoryDays, 'Upgrade copy combines Reflect and Pattern history')
  assert.ok(CORE_FEATURES.includes(`${CORE_LIMITS.reflectHistoryDays} days of Reflect and Pattern history`))
  assert.ok(CORE_FEATURES.includes(`Up to ${CORE_LIMITS.activeGoals} active goals`))
  assert.ok(CORE_FEATURES.includes(`${CORE_LIMITS.coachMessagesPerMonth} Clarity messages per month (up to ${CORE_LIMITS.coachMessagesPerDay}/day)`))
  assert.ok(CORE_FEATURES.includes(`${CORE_LIMITS.coachConversationHistory} recent Clarity conversations`))
  assert.ok(PLUS_FEATURES.includes(`${PLUS_LIMITS.coachMessagesPerMonth} Clarity messages per month (up to ${PLUS_LIMITS.coachMessagesPerDay}/day)`))
  assert.doesNotMatch(read('app/(app)/upgrade/page.tsx'), /const (CORE|PLUS)_FEATURES/)
})

test('database plan limits in the membership migration match the TypeScript limits', () => {
  const sql = read('supabase/migrations/20261106220254_mainline_membership_launch.sql')
  assert.match(sql, new RegExp(`created_at>=now\\(\\)-interval '${CORE_LIMITS.reflectHistoryDays} days'`))
  assert.match(sql, new RegExp(`not is_complete\\)>=${CORE_LIMITS.activeGoals} then`))
  assert.match(sql, new RegExp(`order by updated_at desc,id desc limit ${CORE_LIMITS.coachConversationHistory}\\b`))
  assert.match(sql, new RegExp(`d:=case when arize_billing_private\\.has_plus\\(\\) then ${PLUS_LIMITS.coachMessagesPerDay} else ${CORE_LIMITS.coachMessagesPerDay} end`))
  assert.match(sql, new RegExp(`m:=case when arize_billing_private\\.has_plus\\(\\) then ${PLUS_LIMITS.coachMessagesPerMonth} else ${CORE_LIMITS.coachMessagesPerMonth} end`))
  assert.match(sql, new RegExp(`consume_coach_quota_for_plan\\(${PLUS_LIMITS.coachMessagesPerDay},${PLUS_LIMITS.coachMessagesPerMonth}\\)`))
  assert.match(sql, /lower\(trim\(name\)\)='wins only'/)
  assert.equal(CORE_LIMITS.villageRooms, 'wins_only')
  assert.equal(CORE_LIMITS.villageMedia, false)
  assert.match(sql, /\(message_type='text' and audio_url is null\) or \(select arize_billing_private\.has_plus\(\)\)/)
})

test('Core Friday reflection history uses the same Sunday-start week as goals', () => {
  const sunday = "(date_trunc('week',now()+interval '1 day')-interval '1 day')::date"
  const launch = read('supabase/migrations/20261106220254_mainline_membership_launch.sql')
  const fix = read('supabase/migrations/20261216180000_align_core_friday_reflection_week.sql')
  assert.ok(launch.includes(`week_of>=${sunday}`), 'goal window')
  assert.match(fix, /drop policy if exists mainline_reflection_window on public\.friday_reflections;/)
  assert.ok(fix.includes(`(select arize_billing_private.has_plus()) or week_of>=${sunday}`), 'reflection window')
  assert.doesNotMatch(fix, /date_trunc\('week',now\(\)\)/)
})
