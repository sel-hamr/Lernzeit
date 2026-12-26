import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { AppSkeleton } from '@/app/layout/AppSkeleton'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { useFeedback } from '@/components/ui/feedback'
import { cancelSignIn, continueOffline, finishMerge, getMergeProgress, runMerge, useMergeProgress } from '@/sync/account'
import { mergeSummaryText } from '@/sync/firstSignIn'

/** When a merge that was put off runs again. */
const JOINS_LATER = { online: 'once you’re back online', update: 'after the update' }

/**
 * Stands in for the app, in its frame, while this browser's library goes into the cloud on its first
 * sign-in: the merge replaces what is here, so nothing may be changed meanwhile. A failed merge changed
 * nothing here, so it can run again, or the sign-in can be given up. Opening the app signed in but not
 * yet merged (a closed tab, a failure) starts the merge again. A merge that could not reach the cloud,
 * or that needs an updated app, can be put off, to use this browser's data meanwhile.
 */
export function MergeScreen() {
  const progress = useMergeProgress()
  const { pathname } = useLocation()
  const navigate = useNavigate()

  const backToSignIn = () => {
    // Signed out, / is the landing page.
    if (pathname === '/') void navigate('/login', { replace: true })
    void cancelSignIn()
  }

  useEffect(() => {
    // A sign-in starts the merge itself; this is for a merge that never finished. Only on opening:
    // after a failure, Try again starts it.
    if (getMergeProgress().state === 'idle') void runMerge()
  }, [])

  return (
    <AppSkeleton step={progress.step}>
      <Dialog
        open={progress.state === 'failed'}
        locked
        onClose={() => {}}
        size="sm"
        title={progress.waitFor === 'update' ? 'Update needed' : 'Your library did not load'}
        footer={
          <>
            <Button variant="ghost" onClick={backToSignIn}>
              Back to sign-in
            </Button>
            {progress.waitFor && <Button onClick={() => continueOffline()}>Use offline for now</Button>}
            <Button variant="primary" onClick={() => void runMerge()}>
              Try again
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-2 text-body text-ink-2">
          <p role="alert">{progress.error}</p>
          <p className="text-small text-muted">
            Nothing in this browser was changed.
            {progress.waitFor && ` You can use it offline meanwhile: it joins your cloud ${JOINS_LATER[progress.waitFor]}.`}
          </p>
        </div>
      </Dialog>
    </AppSkeleton>
  )
}

/** Says in the open app what a merge added and folded, once. A browser that brought nothing hears nothing. */
export function MergeNotice() {
  const { state, summary } = useMergeProgress()
  const { toast } = useFeedback()
  useEffect(() => {
    if (state !== 'done') return
    if (summary && (Object.keys(summary.added).length || Object.keys(summary.folded).length)) toast(mergeSummaryText(summary))
    finishMerge()
  }, [state, summary, toast])
  return null
}
