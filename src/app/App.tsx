import { lazy, Suspense, useEffect } from 'react'
import { createBrowserRouter, Navigate, Route, RouterProvider, Routes, useLocation } from 'react-router'
import { FeedbackProvider } from '@/components/ui/feedback'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { UIProvider } from './ui'
import { LibraryAccessProvider } from './libraryAccess'
import { FirstLanguage } from './FirstLanguage'
import { LearningLanguageProvider } from './learningLanguage'
import { AppShell } from './layout/AppShell'
import { TimeZoneEngine, ReminderEngine, SessionNoteDialog, ThemeSync, TimerEngine } from './engines'
import { useStarterUpdates } from './useStarterUpdates'
import { isStandalone } from '@/lib/install'
import { useSyncStatus } from '@/sync/status'
import { TourEngine } from './Tour'
import { LoginPage } from '@/features/login/LoginPage'
import { MergeNotice, MergeScreen } from '@/features/login/MergeScreen'
import { opensApp, startAccountSync, stopAccountSync, useAccount, useMergeProgress } from '@/sync/account'
import { useFeatures } from './plugins'
import { WelcomeFallback } from '@/features/welcome/WelcomeFallback'

const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const WelcomePage = lazy(() => import('@/features/welcome/WelcomePage'))

function PageFallback() {
  return <div className="h-40" aria-busy="true" />
}

function Pages() {
  const { pathname } = useLocation()
  // A feature you turn off loses its routes too, so its addresses go to Today.
  const features = useFeatures()
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageFallback />}>
        <Routes>
          {features.flatMap((feature) => feature.routes.map(({ path, page: Page }) => <Route key={path} path={path} element={<Page />} />))}
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

function Welcome() {
  return (
    <Suspense fallback={<WelcomeFallback />}>
      <WelcomePage />
    </Suspense>
  )
}

/**
 * What a signed-out visitor sees: the landing page at /, and the sign-in page at every other address,
 * which is still there once they sign in. Whoever was here before goes straight to the sign-in page at /
 * too: the installed app, and a User whose session ended, which that page explains.
 */
function SignedOut() {
  const { pathname } = useLocation()
  const sessionEnded = useSyncStatus().state === 'signedOut'
  return pathname === '/' && !sessionEnded && !isStandalone() ? <Welcome /> : <LoginPage />
}

/**
 * The app opens once this browser has an account and its library is in the cloud; until then its frame
 * shows what loads (MergeScreen), never the sign-in page again. That is read
 * from this browser alone, so offline it opens on its own data. A first merge that cannot reach the
 * cloud can be put off: the app then opens on this browser's data, with sync off until it merges.
 * A new User first says what they want to learn (FirstLanguage).
 * The pages offer to change the Library only to an Admin (or without an account): see libraryAccess.
 */
function Root() {
  const { pathname } = useLocation()
  const account = useAccount()
  const merge = useMergeProgress()
  const signedIn = opensApp(account, merge)
  const syncs = Boolean(account?.merged)

  useEffect(() => {
    if (!syncs) return
    startAccountSync()
    return stopAccountSync
  }, [syncs])

  // Reading the account takes a moment; showing the landing or sign-in page meanwhile would flash it.
  if (account === undefined) return null
  return (
    <LibraryAccessProvider account={account}>
      <LearningLanguageProvider>
        <FeedbackProvider>
          <UIProvider>
            <ThemeSync />
            {signedIn && pathname === '/login' ? (
              <Navigate to="/" replace />
            ) : signedIn ? (
              <FirstLanguage syncs={syncs}>
                <MergeNotice />
                <TimerEngine />
                <ReminderEngine />
                <TimeZoneEngine />
                <SessionNoteDialog />
                <TourEngine />
                <AppShell>
                  <Pages />
                </AppShell>
              </FirstLanguage>
            ) : (
              account ? <MergeScreen /> : <SignedOut />
            )}
          </UIProvider>
        </FeedbackProvider>
      </LearningLanguageProvider>
    </LibraryAccessProvider>
  )
}

/** A data router, because only those can stop you leaving a page with unsaved changes. */
const router = createBrowserRouter([
  // The landing page for everyone, signed in or not; signed-out visitors also get it at / (SignedOut).
  { path: '/welcome', element: <Welcome /> },
  { path: '*', element: <Root /> },
])

export function App() {
  useStarterUpdates()
  return <RouterProvider router={router} />
}
