import { CORE_LIMITS, PLUS_LIMITS } from './entitlements.ts'

// Membership-page copy built from the enforced limits, so the numbers members
// read cannot drift from what the app and database apply.
export const CORE_FEATURES = [
  'Daily Reflect check-ins',
  `${CORE_LIMITS.reflectHistoryDays} days of Reflect and Pattern history`,
  `Up to ${CORE_LIMITS.activeGoals} active goals`,
  `${CORE_LIMITS.coachMessagesPerMonth} Clarity messages per month (up to ${CORE_LIMITS.coachMessagesPerDay}/day)`,
  `${CORE_LIMITS.coachConversationHistory} recent Clarity conversations`,
  'Wins Only Village room with text chat',
]

export const PLUS_FEATURES = [
  'Full Reflect and goal history',
  'Unlimited active goals',
  '7, 30, 90-day, and all-time Pattern Map views',
  `${PLUS_LIMITS.coachMessagesPerMonth} Clarity messages per month (up to ${PLUS_LIMITS.coachMessagesPerDay}/day)`,
  'Full Clarity conversation history',
  'Every Village room with text, voice, and video',
  'Reports and exports as they are released',
]
