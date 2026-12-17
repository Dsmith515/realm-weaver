import { useDemoStatus } from '../api/queries'

const feedbackForm = 'https://tally.so/r/xVQQpo'

/**
 * Opens the feedback form in a new tab, in and out of the demo: in the footer, the phone's menu drawer and the demo's
 * banner, which can be closed. A demo can send its visitors to another form with DemoMode:FeedbackUrl (ADR 0015).
 */
export function FeedbackLink({ className }: { className?: string }) {
  const { data } = useDemoStatus()

  return (
    <a className={className} href={data?.feedbackUrl ?? feedbackForm} target="_blank" rel="noopener noreferrer">
      Send feedback<span className="visually-hidden"> (opens in a new tab)</span>
    </a>
  )
}
