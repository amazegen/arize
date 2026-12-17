import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { resolveAccess, type AccessGrantRecord } from '../lib/access/entitlements.ts'
import { grantsForExpectedMode, isBillingEnforcementEnabled, rolloutDecision } from '../lib/access/rollout.ts'
import { billingConfigErrors } from '../lib/billing/config.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const row = (enabled: unknown, stripeMode: unknown = 'live') => ({ error: null, data: { enabled, policyVersion: 'core-plus-v1', stripeMode } })

test('enforcement flag: only "true" (case and spacing ignored) turns it on; unset and anything else stays off', () => {
  for (const value of [undefined, '', 'false', '1', 'yes', 'on', 'enabled']) assert.equal(isBillingEnforcementEnabled(value), false, String(value))
  for (const value of ['true', 'TRUE', ' true ']) assert.equal(isBillingEnforcementEnabled(value), true, value)
  // The preflight is stricter than the runtime: anything but exact "true"/"false" fails billing:check.
  assert.ok(billingConfigErrors({ BILLING_ENFORCEMENT_ENABLED: 'TRUE', STRIPE_CHECKOUT_ENABLED: 'false', NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED: 'false' })
    .includes('BILLING_ENFORCEMENT_ENABLED must be exactly true or false'))
})

test('membership_launch row: unreadable falls back, off keeps everyone on Plus, mode mismatch falls back', () => {
  assert.equal(rolloutDecision({ error: { message: 'rpc missing' }, data: null }, 'live'), 'unavailable')
  assert.equal(rolloutDecision({ error: null, data: null }, 'live'), 'unavailable')
  assert.equal(rolloutDecision(row(false), 'live'), 'billing_disabled')
  assert.equal(rolloutDecision(row('true'), 'live'), 'billing_disabled', 'only boolean true enables')
  // An off row wins over a mode mismatch: everyone keeps Plus rather than falling back.
  assert.equal(rolloutDecision(row(false, 'test'), 'live'), 'billing_disabled')
  assert.equal(rolloutDecision(row(true, 'test'), 'live'), 'unavailable')
  assert.equal(rolloutDecision(row(true, 'live'), undefined), 'unavailable', 'STRIPE_EXPECTED_MODE must be set')
  assert.equal(rolloutDecision(row(true, 'live'), 'live'), 'enforce')
  assert.equal(rolloutDecision(row(true, 'test'), 'test'), 'enforce')
})

test('Stripe-backed grants count only in their own mode; trial and admin grants always count', () => {
  const base = { plan: 'plus', status: 'active', starts_at: '2026-12-01T00:00:00Z', ends_at: null } as const
  const grants: AccessGrantRecord[] = [
    { ...base, source: 'subscription', metadata: { livemode: false } },
    { ...base, source: 'checkout_trial', metadata: { livemode: true } },
    { ...base, source: 'checkout_trial' },
    { ...base, source: 'early_member_trial' },
    { ...base, source: 'admin' },
  ]
  assert.deepEqual(grantsForExpectedMode(grants, 'live').map(g => g.source), ['checkout_trial', 'early_member_trial', 'admin'])
  assert.deepEqual(grantsForExpectedMode(grants, 'test').map(g => g.source), ['subscription', 'early_member_trial', 'admin'])
  const testOnly = grantsForExpectedMode([{ ...base, source: 'subscription', metadata: { livemode: false } }], 'live')
  assert.equal(resolveAccess(testOnly, true, new Date('2026-12-17T00:00:00Z')).plan, 'core', 'a test subscription never unlocks live Plus')
})

test('getUserAccess checks the flag first, then the row, then grants, and falls back on every read failure', () => {
  const server = read('lib/access/server.ts')
  let from = 0
  for (const snippet of [
    'if (!billingEnabled) return resolveAccess([], false)',
    "supabase.rpc('membership_rollout_state')",
    "if (decision === 'unavailable') return unavailable()",
    "if (decision === 'billing_disabled') return resolveAccess([], false)",
    ".from('access_grants')",
    'return unavailable()',
    'grantsForExpectedMode(',
    'return resolveAccess(grants, true)',
  ]) {
    const index = server.indexOf(snippet, from)
    assert.ok(index >= from, `in order: ${snippet}`)
    from = index + snippet.length
  }
  // Fallback is signed continuity, otherwise Core marked temporarily unavailable. Never speculative Plus.
  assert.match(server, /verifyContinuity\(token, userId, process\.env\.BILLING_ACCESS_SIGNING_SECRET \?\? ''\)\s*\?\? \{ \.\.\.resolveAccess\(\[\], true\), temporarilyUnavailable: true \}/)
  assert.doesNotMatch(server, /billingConfigErrors/, 'runtime access does not depend on the checkout preflight')
})

test('the database switch reads only the membership_launch row', () => {
  const sql = read('supabase/migrations/20261106220254_mainline_membership_launch.sql')
  const hasPlus = sql.slice(sql.indexOf('create function arize_billing_private.has_plus()'), sql.indexOf('revoke all on function arize_billing_private.account_active(),arize_billing_private.has_plus()'))
  assert.match(hasPlus, /membership_launch/)
  assert.doesNotMatch(hasPlus, /BILLING_ENFORCEMENT_ENABLED|current_setting/)
  assert.match(sql, /'enabled',enabled,'policyVersion',policy_version,'stripeMode',stripe_mode/)
})
