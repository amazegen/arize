import type { AccessSnapshot } from '../access/entitlements.ts'
import type { BillingEnvironment } from './config.ts'

// The public landing page advertises paid checkout only for a live launch with
// both checkout flags on. Test-mode checkout (Preview, local) stays off there.
export function marketingPaidCheckoutEnabled(env: BillingEnvironment) {
  return env.STRIPE_EXPECTED_MODE === 'live'
    && env.STRIPE_CHECKOUT_ENABLED === 'true'
    && env.NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED === 'true'
}

export function hasBillingSubscription(access: Pick<AccessSnapshot, 'source'>) {
  return access.source === 'checkout_trial' || access.source === 'subscription'
}

export type BillingActionsView = 'setup_in_progress' | 'checkout' | 'manage'

// What the membership page offers. Existing subscribers always reach the
// portal; everyone else sees disabled setup text until public checkout is on.
export function billingActionsView(checkoutEnabled: boolean, access: Pick<AccessSnapshot, 'source'>): BillingActionsView {
  if (hasBillingSubscription(access)) return 'manage'
  return checkoutEnabled ? 'checkout' : 'setup_in_progress'
}
