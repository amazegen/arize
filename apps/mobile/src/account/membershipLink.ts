// External membership link for the United States storefront only.
// App Review Guideline 3.1.1(a) lets US-storefront apps link to web purchases.
// Other storefronts still prohibit this, so App Store availability must stay
// United States only while VITE_NATIVE_WEB_MEMBERSHIP_URL is set.
export type LinkEnv = Record<string,string|boolean|undefined>
export function webMembershipUrl(env: LinkEnv, billingEnabled: boolean): string | null {
  if (!billingEnabled) return null
  const value = env.VITE_NATIVE_WEB_MEMBERSHIP_URL
  if (typeof value !== 'string' || !value) return null
  const url = new URL(value)
  const api = typeof env.VITE_ADULT_API_ORIGIN === 'string' ? env.VITE_ADULT_API_ORIGIN : ''
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('The membership link must be a plain https address.')
  if (!api || url.origin !== api) throw new Error('The membership link must use the configured adult web origin.')
  if (url.hostname === 'students.arizeapp.com') throw new Error('Only the adult app may link to membership.')
  return url.toString()
}
