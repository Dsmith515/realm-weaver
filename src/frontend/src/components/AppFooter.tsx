import { FeedbackLink } from './FeedbackLink'

const linkedIn = 'https://www.linkedin.com/in/dashawn-a-smith/'
const credit = 'Realm Weaver by Dashawn Smith'

function LinkedInLink({ size = 20 }: { size?: number }) {
  return (
    <a className="credit__social" href={linkedIn} target="_blank" rel="noopener noreferrer" aria-label="Dashawn Smith on LinkedIn (opens in a new tab)" title={`${credit} on LinkedIn`}>
      <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    </a>
  )
}

/**
 * The footer across the bottom of the window. Desktop shows it on every page; a phone only on the landing and About
 * pages, where it doesn't take room from a list (nav.css), and keeps the credit in the menu drawer instead.
 */
export function AppFooter({ phone = true }: { phone?: boolean }) {
  return (
    <footer className={`app-footer${phone ? '' : ' app-footer--wide-only'}`}>
      <p className="app-footer__credit">{credit}</p>
      <div className="app-footer__links">
        <FeedbackLink />
        <LinkedInLink />
      </div>
    </footer>
  )
}

/** The credit at the bottom of the phone's menu drawer, always in reach on pages without the footer. */
export function Credit() {
  return (
    <div className="credit">
      <span className="credit__text">{credit}</span>
      <LinkedInLink size={16} />
    </div>
  )
}
