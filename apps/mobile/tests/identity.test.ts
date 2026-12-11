import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('bundle ID, URL scheme and sign-in callback all match', () => {
  const appId = read('capacitor.config.ts').match(/appId: '([^']+)'/)?.[1]
  assert.ok(appId)
  const project = [...read('ios/App/App.xcodeproj/project.pbxproj').matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map(m => m[1])
  assert.ok(project.length >= 2)
  assert.ok(project.every(value => value === appId))
  const plist = read('ios/App/App/Info.plist')
  assert.match(plist, new RegExp(`<key>CFBundleURLSchemes</key><array><string>${appId.replace(/\./g, '\\.')}</string>`))
  assert.match(read('src/account/config.ts'), new RegExp(`callback:'${appId.replace(/\./g, '\\.')}://auth/callback'`))
})

test('privacy manifest declares account data as linked, not tracked, for app functionality only', () => {
  const manifest = read('ios/App/App/PrivacyInfo.xcprivacy')
  for (const type of ['EmailAddress', 'Name', 'UserID', 'OtherUserContent']) assert.match(manifest, new RegExp(`NSPrivacyCollectedDataType${type}<`))
  assert.doesNotMatch(manifest, /NSPrivacyCollectedDataTypeTracking<\/key><true\/>/)
  assert.match(manifest, /<key>NSPrivacyTracking<\/key><false\/>/)
})
