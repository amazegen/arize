import test from 'node:test'
import assert from 'node:assert/strict'
import { webMembershipUrl } from '../src/account/membershipLink.ts'

const base = { VITE_ADULT_API_ORIGIN: 'https://arize-gamma.vercel.app' }

test('membership link stays hidden unless billing is on and a URL is configured', () => {
  assert.equal(webMembershipUrl({ ...base }, true), null)
  assert.equal(webMembershipUrl({ ...base, VITE_NATIVE_WEB_MEMBERSHIP_URL: 'https://arize-gamma.vercel.app/upgrade' }, false), null)
})

test('membership link accepts only the adult web origin over https', () => {
  assert.equal(webMembershipUrl({ ...base, VITE_NATIVE_WEB_MEMBERSHIP_URL: 'https://arize-gamma.vercel.app/upgrade' }, true), 'https://arize-gamma.vercel.app/upgrade')
  assert.throws(() => webMembershipUrl({ ...base, VITE_NATIVE_WEB_MEMBERSHIP_URL: 'http://arize-gamma.vercel.app/upgrade' }, true))
  assert.throws(() => webMembershipUrl({ ...base, VITE_NATIVE_WEB_MEMBERSHIP_URL: 'https://example.com/upgrade' }, true))
  assert.throws(() => webMembershipUrl({ ...base, VITE_NATIVE_WEB_MEMBERSHIP_URL: 'https://arize-gamma.vercel.app/upgrade?ref=app' }, true))
})
