'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, LockKeyhole } from 'lucide-react'
import { useAccess } from '@/components/access/AccessProvider'
import { hasCoreRestrictions } from '@/lib/access/entitlements'
import { createClient } from '@/lib/supabase/client'
import { MOOD_BY_ID, nearestEnergyStop } from '@/lib/reflect'
import type { CheckIn } from '@/lib/types'

function formatWhen(iso: string) {
  const date = new Date(iso)
  const today = new Date()
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (date.toDateString() === today.toDateString()) return `Today · ${time}`
  const sameYear = date.getFullYear() === today.getFullYear()
  return date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) })
}

// Figma 2.5 Your reflections and 2.5b No reflections yet.
export default function ReflectHistoryPage() {
  const supabase = createClient()
  const access = useAccess()
  const isCore = hasCoreRestrictions(access)
  const [checkIns, setCheckIns] = useState<CheckIn[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function loadHistory() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        setLoading(false)
        return
      }

      let query = supabase
        .from('check_ins')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (access.limits.reflectHistoryDays !== null) {
        const since = new Date()
        since.setDate(since.getDate() - access.limits.reflectHistoryDays)
        query = query.gte('created_at', since.toISOString())
      }

      const { data } = await query
      setCheckIns((data ?? []) as CheckIn[])
      setLoading(false)
    }

    loadHistory()
  }, [access.limits.reflectHistoryDays, supabase])

  return (
    <div className="adult-reflect">
      <div className="adult-reflect-top">
        <Link href="/reset" className="adult-reflect-back"><span><ChevronLeft size={20} aria-hidden="true" /></span>Back</Link>
      </div>
      <div className="adult-reflect-heading">
        <h1>Reflections</h1>
        <p>Your past check-ins.</p>
      </div>

      {isCore && (
        <div className="adult-reflect-notice">
          <LockKeyhole size={18} aria-hidden="true" style={{ flexShrink: 0, marginTop: 3 }} />
          <p>Core includes the last {access.limits.reflectHistoryDays} days. <Link href="/upgrade" style={{ fontWeight: 800 }}>See Plus</Link> for your full history.</p>
        </div>
      )}

      {loading ? (
        <div className="adult-reflect-list" aria-busy="true" aria-label="Loading your reflections">
          {[0, 1, 2].map(i => <div key={i} className="adult-skeleton" style={{ minHeight: 96 }} />)}
        </div>
      ) : checkIns.length === 0 ? (
        <div className="adult-reflect-empty">
          <h2>Nothing here yet.</h2>
          <p>Your check-ins will show up here.</p>
          <Link href="/reset" className="adult-primary">Start check-in</Link>
        </div>
      ) : (
        <div className="adult-reflect-list">
          {checkIns.map(checkIn => (
            <article key={checkIn.id} className="adult-reflect-entry">
              <header>
                <time dateTime={checkIn.created_at}>{formatWhen(checkIn.created_at)}</time>
                {checkIn.time_of_day && <span style={{ textTransform: 'capitalize' }}>{checkIn.time_of_day}</span>}
              </header>
              <div className="adult-reflect-recap">
                <span className="adult-reflect-pill adult-reflect-pill-mood">{MOOD_BY_ID[checkIn.mood]?.label ?? checkIn.mood}</span>
                <span className="adult-reflect-pill adult-reflect-pill-energy">Energy · {nearestEnergyStop(checkIn.energy).label}</span>
                {checkIn.emotion_tags?.map(tag => <span key={tag} className="adult-reflect-pill adult-reflect-pill-tag">{tag}</span>)}
              </div>
              {checkIn.journal_text && <p>{checkIn.journal_text}</p>}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
