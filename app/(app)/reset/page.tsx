'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import { ChevronLeft, History } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { MoodType, TimeOfDay } from '@/lib/types'
import { ENERGY_STOPS, MOODS, nearestEnergyStop } from '@/lib/reflect'

const EMOTION_TAGS = [
  'Overwhelmed', 'Focused', 'Undervalued', 'Motivated', 'Anxious',
  'Invisible', 'Resilient', 'Burned out', 'Clear', 'Hopeful',
  'Frustrated', 'Energized', 'Disconnected', 'Proud', 'Drained',
]

const NOTE_LIMIT = 1000

const TIME_CONFIG: Record<TimeOfDay, { label: string; prompts: string[] }> = {
  morning: {
    label: 'Morning check-in',
    prompts: [
      'What would make today feel like a win, even a small one?',
      'What are you carrying into this day that you’d like to set down?',
      'Where do you most need to protect your energy today?',
      'What would it mean to show up fully for yourself today?',
    ],
  },
  midday: {
    label: 'Midday check-in',
    prompts: [
      'What’s been your biggest win so far today?',
      'What do you need to let go of for the rest of the day?',
      'Is there something you’ve been avoiding that needs your attention?',
      'What would make this afternoon feel intentional?',
    ],
  },
  evening: {
    label: 'Evening check-in',
    prompts: [
      'What are you most proud of today?',
      'What would you do differently tomorrow?',
      'What’s one thing you’re grateful for from today?',
      'How are you feeling as you step away from the day?',
    ],
  },
}

const TIMES: { id: TimeOfDay; label: string }[] = [
  { id: 'morning', label: 'Morning' },
  { id: 'midday', label: 'Midday' },
  { id: 'evening', label: 'Evening' },
]

type Step = 1 | 2 | 3

export default function DailyResetPage() {
  const router = useRouter()
  const supabase = createClient()

  const hour = new Date().getHours()
  const defaultTime: TimeOfDay = hour < 12 ? 'morning' : hour < 17 ? 'midday' : 'evening'

  const [step, setStep] = useState<Step>(1)
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(defaultTime)
  const [selectedMood, setSelectedMood] = useState<MoodType | null>(null)
  const [energy, setEnergy] = useState<number | null>(null)
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [journalText, setJournalText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const config = TIME_CONFIG[timeOfDay]
  const todayPrompt = config.prompts[new Date().getDay() % config.prompts.length]
  const mood = MOODS.find(m => m.id === selectedMood)
  const energyStop = energy === null ? null : nearestEnergyStop(energy)
  const energyIndex = energyStop ? ENERGY_STOPS.indexOf(energyStop) : -1

  function toggleTag(tag: string) {
    setSelectedTags(prev => prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag])
  }

  function goBack() {
    setError('')
    if (step === 1) router.push('/home')
    else setStep((step - 1) as Step)
  }

  async function save(includeNote: boolean) {
    if (!selectedMood || energy === null || saving) return
    setError('')
    setSaving(true)

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { router.push('/sign-in'); return }

    const note = includeNote ? journalText.trim() : ''
    const { error: insertError } = await supabase.from('check_ins').insert({
      user_id: user.id,
      mood: selectedMood,
      mood_score: mood?.score ?? 3,
      energy,
      emotion_tags: selectedTags,
      journal_text: note || null,
      time_of_day: timeOfDay,
    })

    if (insertError) {
      setError('Couldn’t save. Your answers are still here.')
      setSaving(false)
      return
    }

    if (timeOfDay === 'morning') {
      const today = new Date().toISOString().split('T')[0]
      const { data: profile } = await supabase.from('profiles').select('streak_count, last_checkin_date').eq('id', user.id).single()
      if (profile) {
        const yesterday = new Date()
        yesterday.setDate(yesterday.getDate() - 1)
        const newStreak = profile.last_checkin_date === yesterday.toISOString().split('T')[0] ? (profile.streak_count ?? 0) + 1 : 1
        await supabase.from('profiles').update({ streak_count: newStreak, last_checkin_date: today }).eq('id', user.id)
      }
    }

    router.push('/reset/complete')
  }

  return (
    <div className="adult-reflect">
      <div className="adult-reflect-top">
        <button type="button" className="adult-reflect-back" onClick={goBack}>
          <span><ChevronLeft size={20} aria-hidden="true" /></span>Back
        </button>
        <div className="adult-reflect-progress">
          <div className="adult-reflect-progress-bars" aria-hidden="true">
            {[1, 2, 3].map(n => <span key={n} data-done={n <= step} />)}
          </div>
          <small>Step {step} of 3</small>
        </div>
        <Link href="/reset/history" className="adult-reflect-history-link"><History size={18} aria-hidden="true" /> Reflections</Link>
      </div>

      {step === 1 && (
        <section aria-labelledby="reflect-feel">
          <div className="adult-reflect-time" role="group" aria-label="Time of day">
            {TIMES.map(t => (
              <button key={t.id} type="button" aria-pressed={timeOfDay === t.id} onClick={() => setTimeOfDay(t.id)}>{t.label}</button>
            ))}
          </div>
          <div className="adult-reflect-heading">
            <p className="adult-eyebrow" style={{ marginTop: 0 }}>{config.label}</p>
            <h1 id="reflect-feel">Feel</h1>
            <p>How are you feeling right now?</p>
          </div>
          <div className="adult-reflect-grid" data-count={MOODS.length}>
            {MOODS.map(m => (
              <button key={m.id} type="button" className="adult-reflect-option" aria-pressed={selectedMood === m.id} onClick={() => setSelectedMood(m.id)}>
                <span className="adult-reflect-option-emoji" aria-hidden="true">{m.emoji}</span>
                {m.label}
              </button>
            ))}
          </div>

          <p className="adult-reflect-section-label">What else is present?<small>Optional · pick any</small></p>
          <div className="adult-reflect-chips">
            {EMOTION_TAGS.map(tag => (
              <button key={tag} type="button" className="adult-reflect-chip" aria-pressed={selectedTags.includes(tag)} onClick={() => toggleTag(tag)}>{tag}</button>
            ))}
          </div>

          <div className="adult-reflect-actions">
            <button type="button" className="adult-primary" disabled={!selectedMood} onClick={() => setStep(2)}>Continue</button>
          </div>
        </section>
      )}

      {step === 2 && (
        <section aria-labelledby="reflect-energy">
          <div className="adult-reflect-heading">
            <h1 id="reflect-energy">Energy</h1>
            <p>Pick the one that matches your energy.</p>
          </div>
          <div className="adult-reflect-energy">
            <div className="adult-reflect-energy-sun" aria-hidden="true">
              <Image src="/design/arize/sun-ring-outer.svg" width={112} height={112} alt="" style={{ transform: `scale(${0.7 + Math.max(energyIndex, 0) * 0.075})` }} />
              <Image src="/design/arize/sun-ring-middle.svg" width={84} height={84} alt="" />
              <Image src="/design/arize/sun-ring-inner.svg" width={56} height={56} alt="" />
            </div>
            <div className="adult-reflect-energy-value" aria-live="polite">
              <strong>{energyStop?.label ?? 'Choose one'}</strong>
              <span>{energyStop?.line ?? 'There’s no wrong answer.'}</span>
            </div>
            <div className="adult-reflect-scale" role="radiogroup" aria-label="Energy" style={{ '--fill': energyIndex > 0 ? energyIndex / 4 : 0 } as React.CSSProperties}>
              {ENERGY_STOPS.map(stop => (
                <button key={stop.label} type="button" role="radio" aria-checked={energyStop === stop} className="adult-reflect-stop" onClick={() => setEnergy(stop.value)}>
                  <i style={{ '--dot': stop.color } as React.CSSProperties} />
                  {stop.label}
                </button>
              ))}
            </div>
          </div>
          <div className="adult-reflect-actions">
            <button type="button" className="adult-primary" disabled={energy === null} onClick={() => setStep(3)}>Continue</button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section aria-labelledby="reflect-note">
          <div className="adult-reflect-heading">
            <h1 id="reflect-note">Note</h1>
            <p>Want to add a few words? Optional.</p>
          </div>
          <div className="adult-reflect-recap">
            {mood && <span className="adult-reflect-pill adult-reflect-pill-mood">{mood.label}</span>}
            {energyStop && <span className="adult-reflect-pill adult-reflect-pill-energy">{energyStop.label}</span>}
            {selectedTags.map(tag => <span key={tag} className="adult-reflect-pill adult-reflect-pill-tag">{tag}</span>)}
          </div>
          <p className="adult-reflect-prompt">“{todayPrompt}”</p>
          <div className="adult-reflect-note">
            <label className="sr-only" htmlFor="adult-reflect-note-text">Your note</label>
            <textarea id="reflect-note-text" value={journalText} maxLength={NOTE_LIMIT} onChange={e => setJournalText(e.target.value)} placeholder="Write freely here…" />
            <small aria-hidden="true">{journalText.length} / {NOTE_LIMIT}</small>
          </div>
          <p className="adult-reflect-private">Only you can see this.</p>

          {error && <p className="adult-reflect-error" role="alert">{error}</p>}

          <div className="adult-reflect-actions">
            <button type="button" className="adult-primary" disabled={saving} onClick={() => save(true)}>
              {saving ? 'Saving…' : error ? 'Try again' : 'Save check-in'}
            </button>
            <button type="button" className="adult-reflect-link" disabled={saving} onClick={() => save(false)}>Skip note</button>
          </div>
        </section>
      )}
    </div>
  )
}
