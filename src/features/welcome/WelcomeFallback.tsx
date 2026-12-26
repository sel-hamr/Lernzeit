import { FLOOR, savedTheme } from './look'

/** The landing page's background while its code loads, so a dark page does not flash white first. */
export function WelcomeFallback() {
  return <div className="min-h-dvh" aria-busy="true" style={{ background: FLOOR[savedTheme()] }} />
}
