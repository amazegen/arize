'use client'

import Link from 'next/link'

// Matches the app instead of Next's default error screen.
export default function Error({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="adult-theme adult-auth">
      <main className="adult-reflect adult-reflect-done" style={{ paddingTop: '18vh' }}>
        <p className="adult-eyebrow">Something went wrong</p>
        <h1 style={{ marginTop: 8 }}>That didn’t load.</h1>
        <p>Check your connection and try again.</p>
        <div className="adult-reflect-actions">
          <button type="button" className="adult-primary" onClick={() => retry()}>Try again</button>
          <Link href="/home" className="adult-reflect-link">Go to Home</Link>
        </div>
      </main>
    </div>
  )
}
