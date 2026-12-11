import { timingSafeEqual } from 'node:crypto'
import type { PushEnv } from './policy.ts'

// Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` to production only.
// The cron path is a separate, default-off switch; the existing POST dispatcher
// and its own secret are unchanged.
export function cronEnabled(env: PushEnv): boolean {
  return env.ARIZE_EDITION === 'adult' && env.BROWSER_PUSH_CRON_ENABLED === 'true'
}

export function cronAuthorized(header: string | null, env: PushEnv): boolean {
  const secret = env.CRON_SECRET ?? ''
  if (secret.length < 32 || secret === env.BROWSER_PUSH_DISPATCH_SECRET) return false
  const a = Buffer.from(header ?? ''), b = Buffer.from(`Bearer ${secret}`)
  return a.length === b.length && timingSafeEqual(a, b)
}
