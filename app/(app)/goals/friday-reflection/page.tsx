import Link from 'next/link'

export default function FridayReflectionPage() {
  return (
    <div className="adult-reflect adult-reflect-done">
      <p className="adult-eyebrow">Friday Reflection</p>
      <h1 style={{ marginTop: 8 }}>Coming soon</h1>
      <p>Close the week with intention.</p>
      <div className="adult-reflect-friday">
        <p>Friday Reflection is being built. It will help you celebrate your wins, process what was hard, and carry only what serves you into next week.</p>
        <p style={{ marginTop: 12 }}>For now, take five minutes to write down three wins from your week, big or small. You showed up. That counts.</p>
      </div>
      <div className="adult-reflect-actions">
        <Link href="/reset" className="adult-primary">Start a check-in</Link>
        <Link href="/goals" className="adult-reflect-link">Back to Goals</Link>
      </div>
    </div>
  )
}
