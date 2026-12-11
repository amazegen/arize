// Sets the iOS bundle ID and sign-in callback in every place they must match.
// Usage: npm run ios:set-identity -- com.amazegen.arize
// Afterwards add <id>://auth/callback to the adult Supabase Auth redirect allow
// list (and remove the old one when it is no longer used), then run ios:sync.
import { readFileSync, writeFileSync } from 'node:fs'
const id = process.argv[2]
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9-]*){2,}$/.test(id ?? '')) { console.error('Give a lower-case reverse-DNS bundle ID, e.g. com.amazegen.arize'); process.exit(2) }
const file = path => new URL(`../${path}`, import.meta.url)
const edits = [
  ['capacitor.config.ts', s => s.replace(/appId: '[^']+'/, `appId: '${id}'`)],
  ['ios/App/App.xcodeproj/project.pbxproj', s => s.replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]+;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${id};`)],
  ['ios/App/App/Info.plist', s => s
    .replace(/(<key>CFBundleURLName<\/key><string>)[^<]+(<\/string>)/, `$1${id}.auth$2`)
    .replace(/(<key>CFBundleURLSchemes<\/key><array><string>)[^<]+(<\/string>)/, `$1${id}$2`)],
  ['src/account/config.ts', s => s.replace(/callback:'[^']+:\/\/auth\/callback'/, `callback:'${id}://auth/callback'`)],
]
for (const [path, edit] of edits) {
  const before = readFileSync(file(path), 'utf8'), after = edit(before)
  if (!after.includes(id)) { console.error(`Could not update ${path}; nothing was written after this point.`); process.exit(1) }
  writeFileSync(file(path), after)
  console.log(`Updated ${path}`)
}
