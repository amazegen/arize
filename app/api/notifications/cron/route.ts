import { cronAuthorized, cronEnabled } from '@/lib/notifications/cron'
import { runDispatch } from '@/lib/notifications/run-dispatch'

// Vercel Cron target (GET once a minute, see vercel.json). Off unless
// BROWSER_PUSH_CRON_ENABLED=true and CRON_SECRET (32+ chars, different from the
// dispatch secret) is set. Sending still also needs every existing push flag.
export const runtime = 'nodejs'
export const maxDuration = 120
const headers = { 'Cache-Control': 'private, no-store', 'Vary': 'Authorization', 'X-Content-Type-Options': 'nosniff' }
export async function GET(request: Request) {
  if (!cronEnabled(process.env)) return new Response(null, { status: 404, headers })
  if (!cronAuthorized(request.headers.get('authorization'), process.env)) return new Response(null, { status: 401, headers })
  if (new URL(request.url).search) return new Response(null, { status: 400, headers })
  const outcome = await runDispatch(process.env)
  return Response.json({ state: outcome.body.state ?? 'unavailable', stop: outcome.body.stop ?? null }, { status: outcome.status, headers })
}
