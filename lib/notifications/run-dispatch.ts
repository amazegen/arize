import { dispatchPush } from './delivery.ts'
import { pushStore } from './server.ts'
import { pushEnabled } from './policy.ts'
import { boundedPushTransport } from './transport.ts'

export type DispatchOutcome = { status: number; body: Record<string, unknown> }

// One dispatch run shared by the authenticated POST route and the Vercel Cron route.
export async function runDispatch(env: Record<string, string | undefined>): Promise<DispatchOutcome> {
  if (!pushEnabled(env) || env.BROWSER_PUSH_SEND_ENABLED !== 'true') return { status: 200, body: { state: 'disabled' } }
  try {
    const store = pushStore(), result = await dispatchPush(store, env, boundedPushTransport())
    let monitoringUnavailable = false
    try { await store.call('browser_push_record_run', { p_summary: result }) } catch { monitoringUnavailable = true }
    return { status: result.state === 'partial' ? 503 : 200, body: { ...result, monitoringUnavailable } }
  } catch { return { status: 503, body: { error: 'Reminder dispatch unavailable.' } } }
}
