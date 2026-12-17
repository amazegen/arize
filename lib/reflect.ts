import type { MoodType } from '@/lib/types'

// The five stored moods. Pattern Map reads mood and mood_score, so these stay as they are.
export const MOODS: { id: MoodType; emoji: string; label: string; score: number }[] = [
  { id: 'tense', emoji: '😤', label: 'Tense', score: 1 },
  { id: 'meh', emoji: '😐', label: 'Meh', score: 2 },
  { id: 'steady', emoji: '🌿', label: 'Steady', score: 3 },
  { id: 'grounded', emoji: '✨', label: 'Grounded', score: 4 },
  { id: 'thriving', emoji: '🌟', label: 'Thriving', score: 5 },
]

export const MOOD_BY_ID = Object.fromEntries(MOODS.map(m => [m.id, m])) as Record<MoodType, (typeof MOODS)[number]>

// Figma 2.2: a five-stop energy scale, green → orange-gold. Stored on the existing 0–10 energy column.
export const ENERGY_STOPS = [
  { label: 'Low', line: 'Running on empty.', value: 2, color: '#e3f1e6' },
  { label: 'Tired', line: 'Getting by.', value: 4, color: '#cfe5d5' },
  { label: 'Okay', line: 'Somewhere in the middle.', value: 6, color: '#fff4d6' },
  { label: 'Good', line: 'Feeling steady.', value: 8, color: '#ffc93c' },
  { label: 'High', line: 'Ready to go.', value: 10, color: '#f99655' },
] as const

export type EnergyStop = (typeof ENERGY_STOPS)[number]

// Older check-ins used a 0–10 slider, so any stored value maps to the closest stop.
export function nearestEnergyStop(energy: number): EnergyStop {
  return ENERGY_STOPS.reduce((best, stop) => Math.abs(stop.value - energy) <= Math.abs(best.value - energy) ? stop : best)
}
