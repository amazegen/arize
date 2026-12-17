export type BillingEnvironment = Record<string, string | undefined>

export function billingAppOrigin(value: string | undefined) {
  const url = new URL(value ?? '')
  const loopback = ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/'
    || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))) {
    throw new Error('App URL must be an HTTPS origin (local HTTP allowed only on loopback)')
  }
  return url.origin
}

// Opt-in for local and Preview testing of Core limits while checkout stays off.
// It is honored only outside Vercel production and never with live Stripe, and
// it relaxes nothing except the enforcement-needs-checkout launch rule.
export const ENFORCEMENT_WITHOUT_CHECKOUT_FLAG = 'BILLING_ENFORCEMENT_WITHOUT_CHECKOUT_FOR_TESTING'

export function enforcementWithoutCheckoutAllowed(env: BillingEnvironment) {
  return env[ENFORCEMENT_WITHOUT_CHECKOUT_FLAG] === 'true'
    && env.VERCEL_ENV !== 'production'
    && env.STRIPE_EXPECTED_MODE !== 'live'
}

export function billingConfigErrors(env: BillingEnvironment) {
  const errors: string[] = []
  for (const flag of ['BILLING_ENFORCEMENT_ENABLED', 'STRIPE_CHECKOUT_ENABLED', 'NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED']) {
    if (!['true', 'false'].includes(env[flag] ?? '')) errors.push(`${flag} must be exactly true or false`)
  }
  const checkout = env.STRIPE_CHECKOUT_ENABLED === 'true'
  const enforce = env.BILLING_ENFORCEMENT_ENABLED === 'true'
  const testingOptIn = env[ENFORCEMENT_WITHOUT_CHECKOUT_FLAG]
  if (testingOptIn !== undefined && !['true', 'false'].includes(testingOptIn)) errors.push(`${ENFORCEMENT_WITHOUT_CHECKOUT_FLAG} must be exactly true or false when set`)
  if (testingOptIn === 'true' && env.VERCEL_ENV === 'production') errors.push(`${ENFORCEMENT_WITHOUT_CHECKOUT_FLAG} is for local and Preview testing only; remove it from Production`)
  if (testingOptIn === 'true' && env.STRIPE_EXPECTED_MODE === 'live') errors.push(`${ENFORCEMENT_WITHOUT_CHECKOUT_FLAG} must never be combined with live Stripe`)
  if (checkout !== (env.NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED === 'true')) errors.push('Checkout flags must match')
  if (enforce && !checkout && !enforcementWithoutCheckoutAllowed(env)) errors.push('Membership enforcement requires available checkout')
  if (!checkout && !enforce) return errors
  const mode = env.STRIPE_EXPECTED_MODE
  if (!['test', 'live'].includes(mode ?? '')) errors.push('STRIPE_EXPECTED_MODE must be test or live')
  if (!env.ARIZE_STRIPE_SECRET_KEY?.startsWith(`rk_${mode}_`)) errors.push('Use a mode-matched restricted Stripe key')
  for (const [key, prefix] of [
    ['STRIPE_EXPECTED_ACCOUNT_ID', 'acct_'], ['STRIPE_PRICE_MONTHLY', 'price_'],
    ['STRIPE_PRICE_ANNUAL', 'price_'], ['STRIPE_PORTAL_CONFIGURATION_ID', 'bpc_'],
    ['STRIPE_WEBHOOK_SECRET', 'whsec_'],
  ]) if (!env[key]?.startsWith(prefix)) errors.push(`${key} is missing or invalid`)
  if (env.STRIPE_PRICE_MONTHLY === env.STRIPE_PRICE_ANNUAL) errors.push('Monthly and annual prices must differ')
  if (!env.SUPABASE_SERVICE_ROLE_KEY) errors.push('SUPABASE_SERVICE_ROLE_KEY is required')
  if (enforce && (env.BILLING_ACCESS_SIGNING_SECRET?.length ?? 0) < 32) errors.push('Membership continuity needs a server-only signing secret of at least 32 characters')
  try {
    billingAppOrigin(env.NEXT_PUBLIC_APP_URL)
  } catch { errors.push('NEXT_PUBLIC_APP_URL must be an HTTPS origin (local HTTP allowed only on loopback)') }
  if (env.VERCEL_ENV === 'preview' && mode === 'live') errors.push('Preview deployments must never use live Stripe')
  return errors
}
