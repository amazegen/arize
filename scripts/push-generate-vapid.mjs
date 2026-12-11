// Run once on the operator's own computer: `node scripts/push-generate-vapid.mjs`.
// Prints a new adult Web Push key pair to paste into the Arize Team Vercel
// project. Nothing is written to disk or sent anywhere. Never commit the output,
// never reuse Student keys, and never rotate a live pair without a re-subscribe plan.
import { generateVAPIDKeys } from 'web-push'
const { publicKey, privateKey } = generateVAPIDKeys()
console.log('NEXT_PUBLIC_BROWSER_PUSH_VAPID_PUBLIC_KEY=' + publicKey)
console.log('BROWSER_PUSH_VAPID_PRIVATE_KEY=' + privateKey)
console.log('# Also set BROWSER_PUSH_CONTACT=mailto:<monitored address>')
