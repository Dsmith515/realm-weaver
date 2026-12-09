import { useState } from 'react'
import { useDemoStatus } from '../api/queries'

// One formatter, made once. `undefined` means "the visitor's own locale", so a visitor in Berlin sees 10:00 and one in
// Chicago sees 3:00 AM. timeZoneName adds "CST", "GMT+1" and so on, so nobody has to guess which time zone it is.
const resetTime = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
})

// sessionStorage, not localStorage: a hidden banner comes back when the tab closes, so the privacy warning is seen again.
const bannerKey = 'realm-weaver.demo-banner'

function loadDisplayed(): boolean {
  try {
    return sessionStorage.getItem(bannerKey) !== 'hidden'
  } catch {
    return true
  }
}

function saveDisplayed(displayed: boolean) {
  try {
    sessionStorage.setItem(bannerKey, displayed ? 'displayed' : 'hidden')
  } catch {
    // Private mode or blocked storage: the banner just won't remember.
  }
}

/**
 * The hosted demo's notice above the app (ADR 0015): that it's a demo, when it resets, not to enter personal details,
 * and where to send feedback. It renders nothing outside the demo.
 */
export function DemoBanner() {
  const { data } = useDemoStatus()
  const [isDisplayed, setIsDisplayed] = useState(loadDisplayed)

  const handleDismiss = () => {
    setIsDisplayed(false)
    saveDisplayed(false)
  }

  // Loading, an error or not a demo: show nothing. `?.` means "data may be undefined".
  if (!data?.enabled) return null

  // Maintenance is worth seeing every time, so the paused notice can't be hidden.
  if (data.paused) {
    return (
      <aside className="demo-banner demo-banner--paused" aria-label="Demo notice">
        <p className="demo-banner__text">
          <strong>The demo is paused for maintenance.</strong> You can look around, but changes are off until maintenance
          is complete.
        </p>
      </aside>
    )
  }

  if (!isDisplayed) return null

  return (
    <aside className="demo-banner" aria-label="Demo notice">
      <p className="demo-banner__text">
        <strong className="demo-banner__label">Public demo:</strong>{' '}
        {data.nextResetUtc ? (
          <>
            Everything here resets every night at{' '}
            <time dateTime={data.nextResetUtc}>{resetTime.format(new Date(data.nextResetUtc))}</time>.
          </>
        ) : (
          'Everything here resets every night.'
        )}{' '}
        <span className="demo-banner__warning">Don't enter personal details.</span>
      </p>
      {data.feedbackUrl && (
        <a className="demo-banner__link" href={data.feedbackUrl} target="_blank" rel="noopener noreferrer">
          Send feedback<span className="visually-hidden"> (opens in a new tab)</span>
        </a>
      )}
      <button type="button" className="icon-button demo-banner__close" aria-label="Hide the demo notice" onClick={handleDismiss}>
        <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </aside>
  )
}
