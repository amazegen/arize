import Link from 'next/link'

// Replaces Next's default 404, which turns black in dark mode.
export default function NotFound() {
  return (
    <div className="adult-theme adult-auth">
      <main className="adult-reflect adult-reflect-done" style={{ paddingTop: '18vh' }}>
        <p className="adult-eyebrow">Page not found</p>
        <h1 style={{ marginTop: 8 }}>We couldn’t find that page.</h1>
        <p>It may have moved, or the link may be wrong.</p>
        <div className="adult-reflect-actions">
          <Link href="/home" className="adult-primary">Go to Home</Link>
        </div>
      </main>
    </div>
  )
}
