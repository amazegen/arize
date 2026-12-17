import Image from 'next/image'
import Link from 'next/link'

// Figma 2.4 Check-in · Done.
export default function ResetCompletePage() {
  return (
    <div className="adult-reflect adult-reflect-done">
      <div className="adult-reflect-energy-sun" aria-hidden="true">
        <Image src="/design/arize/sun-ring-outer.svg" width={200} height={200} alt="" />
        <Image src="/design/arize/sun-ring-middle.svg" width={148} height={148} alt="" />
        <Image src="/design/arize/sun-ring-inner.svg" width={100} height={100} alt="" />
      </div>
      <h1>Saved.</h1>
      <p>Nice work checking in today.</p>
      <div className="adult-reflect-actions">
        <Link href="/home" className="adult-primary">Back to Home</Link>
        <Link href="/coach" className="adult-reflect-white">Talk it through with Clarity</Link>
        <Link href="/goals/patterns" className="adult-reflect-link">See your patterns</Link>
      </div>
    </div>
  )
}
