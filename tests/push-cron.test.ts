import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { cronAuthorized, cronEnabled } from '../lib/notifications/cron.ts'

const secret = 'c'.repeat(40)

test('cron dispatch stays off unless the adult cron switch is on', () => {
  assert.equal(cronEnabled({ ARIZE_EDITION: 'adult' }), false)
  assert.equal(cronEnabled({ ARIZE_EDITION: 'student', BROWSER_PUSH_CRON_ENABLED: 'true' }), false)
  assert.equal(cronEnabled({ ARIZE_EDITION: 'adult', BROWSER_PUSH_CRON_ENABLED: 'true' }), true)
})

test('cron requires its own long secret, never the dispatch secret', () => {
  assert.equal(cronAuthorized(`Bearer ${secret}`, { CRON_SECRET: secret }), true)
  assert.equal(cronAuthorized(`Bearer ${secret}x`, { CRON_SECRET: secret }), false)
  assert.equal(cronAuthorized(null, { CRON_SECRET: secret }), false)
  assert.equal(cronAuthorized('Bearer short', { CRON_SECRET: 'short' }), false)
  assert.equal(cronAuthorized(`Bearer ${secret}`, { CRON_SECRET: secret, BROWSER_PUSH_DISPATCH_SECRET: secret }), false)
})

test('cron route reuses the shared dispatcher and exposes no provider detail', () => {
  const route = readFileSync(new URL('../app/api/notifications/cron/route.ts', import.meta.url), 'utf8')
  assert.match(route, /cronEnabled\(process\.env\)/)
  assert.match(route, /cronAuthorized\(/)
  assert.match(route, /runDispatch\(process\.env\)/)
  assert.doesNotMatch(route, /console\.|endpoint|p256dh/)
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  assert.deepEqual(vercel.crons, [{ path: '/api/notifications/cron', schedule: '* * * * *' }])
  assert.match(readFileSync(new URL('../proxy.ts', import.meta.url), 'utf8'), /'\/api\/notifications\/cron'\]/)
  assert.match(readFileSync(new URL('../.env.example', import.meta.url), 'utf8'), /BROWSER_PUSH_CRON_ENABLED=false/)
})
