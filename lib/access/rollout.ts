import type { AccessGrantRecord } from './entitlements.ts'

// Pure steps of getUserAccess(), kept free of Supabase and Next so the
// enforcement activation path can be unit-tested. Behavior is unchanged.

export function isBillingEnforcementEnabled(value: string | undefined) {
  return value?.trim().toLowerCase() === 'true'
}

export type RolloutRead = { error: unknown; data: unknown }

// What the membership_rollout_state() answer means for this deployment:
// - 'unavailable': the row could not be read, or its Stripe mode does not match
//   STRIPE_EXPECTED_MODE. The caller falls back to signed continuity or Core.
// - 'billing_disabled': the row is off. Everyone keeps Plus-level access.
// - 'enforce': read the member's grants and apply Core/Plus limits.
export type RolloutDecision = 'unavailable' | 'billing_disabled' | 'enforce'

export function rolloutDecision(rollout: RolloutRead, expectedMode: string | undefined): RolloutDecision {
  if (rollout.error || !rollout.data) return 'unavailable'
  const state = rollout.data as { enabled?: unknown; stripeMode?: unknown }
  if (state.enabled !== true) return 'billing_disabled'
  if (state.stripeMode !== expectedMode) return 'unavailable'
  return 'enforce'
}

// Stripe-backed grants count only when their livemode matches this deployment,
// so test-mode subscriptions never unlock Plus in a live deployment (or the
// reverse). Early-member trials and admin grants are not Stripe-backed.
export function grantsForExpectedMode(grants: AccessGrantRecord[], expectedMode: string | undefined) {
  return grants.filter(grant =>
    !['subscription', 'checkout_trial'].includes(grant.source)
    || grant.metadata?.livemode === (expectedMode === 'live'))
}
