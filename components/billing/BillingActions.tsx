'use client'

import { useRef, useState } from 'react'
import { ArrowUpRight, CreditCard, LoaderCircle, LockKeyhole } from 'lucide-react'
import { useAccess } from '@/components/access/AccessProvider'
import { validBillingUrl, type BillingPeriod } from '@/lib/billing/policy'
import { billingActionsView } from '@/lib/billing/checkout-state'

type PendingAction = BillingPeriod | 'portal' | null

export function BillingActions() {
  const access = useAccess()
  const [pending, setPending] = useState<PendingAction>(null)
  const [message, setMessage] = useState<string | null>(null)
  const keys = useRef<Partial<Record<BillingPeriod, string>>>({})
  const busy = useRef(false)
  // Keep the literal NEXT_PUBLIC_ read so Next inlines it into the client bundle.
  const view = billingActionsView(process.env.NEXT_PUBLIC_BILLING_CHECKOUT_ENABLED === 'true', access)
  const hasSubscription = view === 'manage'

  async function openBilling(path: 'checkout' | 'portal', period?: BillingPeriod) {
    if (busy.current) return
    busy.current = true
    setPending(period ?? 'portal')
    setMessage(null)

    try {
      const response = await fetch(`/api/billing/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(path === 'checkout' && period ? { 'X-Idempotency-Key': keys.current[period] ??= crypto.randomUUID() } : {}),
        },
        body: path === 'checkout' ? JSON.stringify({ period }) : undefined,
        signal: AbortSignal.timeout(20_000),
      })
      const result = await response.json() as { url?: string; error?: string }
      if (!response.ok || !validBillingUrl(result.url, path)) throw new Error(result.error ?? 'Unable to open secure billing. Please try again.')
      window.location.assign(result.url!)
    } catch (error) {
      setPending(null)
      setMessage(error instanceof Error ? error.message : 'Unable to open Stripe. Please try again.')
      busy.current = false
    }
  }

  if (view === 'setup_in_progress') {
    return (
      <div><button disabled style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', border: 0, borderRadius: '12px', padding: '13px', marginTop: '20px', background: "var(--yellow-soft)", color: 'var(--muted)', fontFamily: "var(--font-adult)", fontWeight: 700, cursor: 'not-allowed' }}>
        <LockKeyhole size={15} /> Secure checkout setup in progress
      </button><button className="billing-secondary" onClick={() => openBilling('portal')} disabled={pending !== null}>Existing member? Manage billing</button>{message && <p role="alert">{message}</p>}</div>
    )
  }

  return (
    <div style={{ marginTop: '20px' }}>
      {message && (
        <p role="status" style={{ background: "var(--yellow-soft)", border: "1px solid var(--yellow)", borderRadius: '10px', color: 'var(--ink)', fontSize: "14px", lineHeight: 1.45, marginBottom: '10px', padding: '10px' }}>
          {message}
        </p>
      )}

      {hasSubscription ? (
        <button onClick={() => openBilling('portal')} disabled={pending !== null} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', border: 0, borderRadius: '12px', padding: '13px', background: "var(--orange)", color: "var(--ink)", fontFamily: "var(--font-adult)", fontWeight: 700, cursor: pending ? 'wait' : 'pointer' }}>
          {pending === 'portal' ? <LoaderCircle className="billing-spinner" size={16} /> : <CreditCard size={16} />}
          Manage membership
        </button>
      ) : (
        <div style={{ display: 'grid', gap: '9px' }}>
          <button onClick={() => openBilling('checkout', 'monthly')} disabled={pending !== null} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', border: 0, borderRadius: '12px', padding: '13px', background: "var(--orange)", color: "var(--ink)", fontFamily: "var(--font-adult)", fontWeight: 700, cursor: pending ? 'wait' : 'pointer' }}>
            {pending === 'monthly' ? <LoaderCircle className="billing-spinner" size={16} /> : <ArrowUpRight size={16} />}
            Continue with monthly
          </button>
          <button onClick={() => openBilling('checkout', 'annual')} disabled={pending !== null} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '7px', border: "1px solid var(--yellow)", borderRadius: '12px', padding: '12px', background: 'transparent', color: "var(--green)", fontFamily: "var(--font-adult)", fontWeight: 700, cursor: pending ? 'wait' : 'pointer' }}>
            {pending === 'annual' ? <LoaderCircle className="billing-spinner" size={16} /> : <ArrowUpRight size={16} />}
            Continue with annual
          </button>
        </div>
      )}

      {!hasSubscription && (
        <button onClick={() => openBilling('portal')} disabled={pending !== null} style={{ width: '100%', border: 0, background: 'transparent', color: 'var(--muted)', fontFamily: "var(--font-adult)", fontSize: "14px", marginTop: '10px', cursor: pending ? 'wait' : 'pointer' }}>
          Already subscribed? Manage billing
        </button>
      )}
      {!hasSubscription && <p className="billing-fineprint">New billing customers get a 7-day trial with a card required. Returning customers are charged the price shown at checkout; a new trial is not guaranteed. Cancel in Manage membership before the trial ends to avoid the first charge.</p>}
    </div>
  )
}
