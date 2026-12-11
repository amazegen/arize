# iOS app, reminders and App Store — readiness map (December 11, 2026)

Branch `ios/app-store-readiness`, based on main `f9d0c18`. Prepared by More Life Consulting.
Nothing here was merged, deployed, signed, uploaded or sent to Apple. No production
setting, database, Stripe or Apple account was touched.

The iOS app, push notifications and App Store submission are **not part of the signed
October 11 agreement** (see HANDOFF section 6). This document maps what remains so the
work can be scoped.

## Where each open step stands

| Step | Built already | Still needed | Who / where |
| --- | --- | --- | --- |
| 1. Reminders (browser + iOS, opt-in, generic) | Browser Web Push (opt-in card, generic text, 5-device cap, queue, kill switches, diagnostics page). iOS app has on-device daily reminders (local notifications, no server). | Production VAPID keys and flags, a scheduler, one controlled delivery test, iPhone check. | Owner's Vercel account, Mac, iPhone |
| 2. iOS app with real functionality (4.2) | Capacitor app with sign-in, Keychain session, Goals, Clarity, Village text, profile, deletion, grounding, reminders. Unsigned Debug/Release builds compile on the Mac. | Final bundle ID and app name, icon and splash, production config, native API switched on in production, device test pass. | Curtis (identity, artwork), Mac + Xcode, iPhone |
| 3. Privacy policy in app + App Store Connect | Links on sign-up, onboarding, footer, and now Profile. | Updated policy text (Curtis's compliance policy), App Privacy answers in App Store Connect. | Curtis (policy), App Store Connect |
| 4. Web membership link in iOS app | Added on this branch, off by default, US storefront only. | Turn on only after live billing; keep App Store availability to the United States. | Config + App Store Connect |
| 5. Re-check Apple rules | Done December 11 (below). | Re-check the week of submission. | — |
| 6. Submit with reviewer demo login | — | App Store Connect record, listing, screenshots, demo account, archive and upload, review replies. | Apple Developer team access, Mac + Xcode |

## Changes on this branch

- Profile shows a **Privacy** card with the privacy policy and terms links (Guideline 5.1.1(i)
  asks for an easily reachable policy link inside the app).
- Profile can show **Manage membership on the web**, opening the adult `/upgrade` page in the
  in-app browser. It appears only when billing is enabled **and**
  `VITE_NATIVE_WEB_MEMBERSHIP_URL` is set to an https address on the same origin as
  `VITE_ADULT_API_ORIGIN`. Empty by default. No price, checkout or Stripe address is in the app.
  New unit tests: `apps/mobile/tests/membership-link.test.ts`.
- App display name `Arize` (was `Arize Foundation`) in `capacitor.config.ts` and `Info.plist`.
- `Info.plist`: `UIRequiredDeviceCapabilities` now `arm64` (was the 32-bit `armv7`), and
  `ITSAppUsesNonExemptEncryption = false` (the app only uses standard HTTPS), which answers the
  export-compliance question on every upload.

**Not yet run:** mobile typecheck, tests and `ios:sync` need `npm ci` in `apps/mobile`.
Run `npm ci && npm run typecheck && npm test && npm run build && npm run ios:sync` before merging.

The bundle ID is still the unregistered `com.amazegen.arize.dev`. When Curtis confirms the
production ID (suggested `com.amazegen.arize`), run `npm run ios:set-identity` as described below.

## Later changes on this branch (December 11, afternoon)

- **Reminder scheduler:** new `GET /api/notifications/cron` for Vercel Cron, listed in
  `vercel.json` to run once a minute. It does nothing unless `BROWSER_PUSH_CRON_ENABLED=true`
  and `CRON_SECRET` (32+ characters, different from `BROWSER_PUSH_DISPATCH_SECRET`) are set,
  and it still needs every existing push flag before anything is sent. It shares one dispatch
  runner with the existing POST route and skips the sign-in middleware like that route.
  Per-minute cron needs a Vercel Pro team; confirm the Arize Team plan before merging, because
  a Hobby team rejects a per-minute schedule at deploy time.
- **Key helper:** `node scripts/push-generate-vapid.mjs` prints a new adult Web Push key pair to
  paste into Vercel. Nothing is saved or sent.
- **App identity in one step:** `npm run ios:set-identity -- com.amazegen.arize` (from
  `apps/mobile`) updates the bundle ID, URL scheme and sign-in callback together. A test checks
  they match. Then add `<id>://auth/callback` to the adult Supabase Auth redirect list.
- **Privacy manifest:** now declares email, name, user ID, user content and purchase history as
  linked to the account, not used for tracking, for app functionality only. Draft for AmazeGen
  review; it must match the App Store answers and the published policy.
- Checks run: root lint, typecheck and 125 tests; optimized web build (fictional settings);
  mobile typecheck, 21 tests and Vite build.

## Reminders: why the two test notifications did not appear

Both November 25 test sends were accepted by Google's push service. The Mac then had two
confirmed display blockers: first, macOS notifications for Google Chrome were **off**; for the
second send, **Do Not Disturb was on** (shared across devices). The service worker code calls
`showNotification` correctly in an offline check. So the evidence points to the Mac's display
settings, not the code, but delivery to the worker was never proven.

Next test (one send, with the owner's yes):
1. On the Mac, turn Focus / Do Not Disturb off for a few minutes and confirm Chrome
   notifications are allowed in System Settings.
2. Open the local diagnostics page, send **one** generic reminder, refresh diagnostics.
   - `push_received` + `display_resolved` + banner seen = pass.
   - `display_resolved`, no banner = macOS display setting.
   - no `push_received` = transport or key problem.
3. Repeat once on an iPhone with Arize added to the Home Screen (iOS 16.4 or later; Safari tabs
   cannot receive Web Push).

**Recommendation:** for the iOS app, keep the existing on-device daily reminder. It meets
"opt-in, generic" without Apple push keys, a server queue or an APNs certificate. Remote APNs
push is only worth building if Curtis wants messages triggered from the server.

Production switch-on (after Curtis approves the privacy wording):
`NEXT_PUBLIC_BROWSER_PUSH_ENABLED`, `BROWSER_PUSH_ENABLED`, a dedicated adult VAPID pair,
`BROWSER_PUSH_CONTACT`, `BROWSER_PUSH_DISPATCH_SECRET`, then `BROWSER_PUSH_SEND_ENABLED` and the
database `browser_push_control.enabled` only after the delivery test passes. One scheduler
POSTs `/api/notifications/dispatch` about once a minute (see `scripts/push-scheduler.mjs`).

## Apple rules checked December 11, 2026

Source: App Review Guidelines at developer.apple.com, read December 11.

- **3.1.1 / 3.1.1(a):** apps on the **United States storefront** may include buttons and links to
  web purchases without an entitlement. Every other storefront still forbids them. Keep the app
  US-only while the membership link is on. Apple currently charges no commission on US link-out
  purchases, but the court case on a future fee is still open (Supreme Court term from October
  2026), so check again before submission.
- **3.1.3(b):** members who bought on the web may use Plus in the app.
- **5.1.1(v):** account deletion inside the app is required. It exists (Profile → Delete account).
- **4.2:** the app must be more than a repackaged website. The bundled native screens (not a
  remote web shell) help here.
- **5.1.2(i):** personal data shared with third-party AI must be disclosed and the user must give
  explicit permission first. The native app already has an AI consent step before Clarity; the
  App Privacy answers and policy must name the AI provider.
- **1.2:** Village needs filtering, reporting, blocking and published contact information.
  Report/block and moderation exist; confirm a support contact on the listing.
- **2.1(a):** a working demo account must be in the review notes and the backend must be on.
- Wellness framing: keep "not a medical or emergency service" and crisis numbers visible
  (already in the footer).

## App Store Connect drafts (for Curtis to approve)

**Name:** Arize  
**Subtitle (30 max):** Check-ins, goals and calm  
**Category:** Health & Fitness (secondary: Lifestyle)  
**Age rating:** answer the questionnaire honestly; user-generated content (Village) and
mental-health topics usually lead to 12+ or higher.  
**Availability:** United States only while the web membership link is enabled.

**Promotional text:** A steady place for daily check-ins, small goals and a supportive
community.

**Description (draft):**
Arize helps you slow down and take care of yourself, one day at a time.
- Daily check-ins to notice how you are doing
- Simple goals you can actually keep
- Clarity, an AI guide for reflection and next steps (not a therapist or emergency service)
- Village, a moderated community where you can report or block anyone
- A short grounding exercise that works offline
- Optional daily reminder with no private details on your lock screen
Arize is not a medical or emergency service. In immediate danger call 911; in the U.S. call or
text 988 for crisis support.

**Keywords (100 max):** wellness,check-in,mood,goals,journal,mindfulness,grounding,community,habits

**Support URL / Marketing URL / Privacy Policy URL:** Curtis to confirm (privacy currently
`https://amazegen.com/privacy.html`).

**App Privacy (draft answers, confirm against the final policy):**
| Data | Linked to user | Used for |
| --- | --- | --- |
| Email address, name | Yes | App functionality (account) |
| User ID | Yes | App functionality |
| Other user content (check-ins, goals, Clarity chats, Village posts) | Yes | App functionality |
| Health & fitness: none collected through HealthKit | — | — |
| Purchases (membership status, bought on the web) | Yes | App functionality |
Tracking: **No**. Third-party AI processing of Clarity messages must be disclosed in the policy.

**Review notes (draft):** Arize is an adult wellness app. Sign in with the demo account below.
Clarity is an AI reflection guide and shows crisis resources. Village is moderated with report
and block. Account deletion: Profile → Delete account. Memberships are sold on our website;
on the US storefront the app links to it from Profile. The demo account details go here
(never in this repository).

**Screenshots:** 6.9-inch iPhone set required (1320×2868 or 1290×2796). Take them from the
signed build on the simulator: Home, Goals, Clarity, Village, Profile/reminder.

## Mac / Xcode / iPhone checklist (owner)

1. Confirm Apple Developer team access on AmazeGen's team (Admin or App Manager role).
2. Register the production bundle ID; create the App Store Connect app record.
3. `apps/mobile`: `npm ci`, typecheck, tests, build with production `VITE_*` values, `ios:sync`.
4. Xcode: select the AmazeGen team, automatic signing, add the final icon (1024×1024, no alpha).
5. Run on an iPhone: sign-up/confirm, sign-in, lock/unlock, Goals, Clarity with consent,
   Village report/block, reminder on/off, account deletion of a test account, VoiceOver and
   large text spot check.
6. Production web settings (Arize Team on Vercel): `NATIVE_API_ENABLED=true`,
   `NATIVE_ALLOWED_ORIGINS=capacitor://localhost`. Only with approval.
7. Archive → upload → TestFlight internal test → submit with the demo account.
