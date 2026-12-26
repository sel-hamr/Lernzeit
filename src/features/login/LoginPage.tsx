import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import clsx from 'clsx'
import { CircleAlert, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/Button'
import { Field, Input } from '@/components/ui/form'
import { useMediaQuery } from '@/lib/browser'
import { OtherAccountError, failureMessage, signIn } from '@/sync/account'
import { useSyncStatus } from '@/sync/status'
import { AboutLink, LoginSlides } from './LoginSlides'
import { OtherAccountNotice } from './OtherAccountNotice'

/* 16px on phones, because iPhones zoom the page into any smaller field. */
const fieldSize = 'h-12! rounded-[10px]! border-line-strong! text-[16px]! focus:border-accent! aria-invalid:border-red-ink! lg:text-body!'

/** Signs in to the Lernzeit cloud. Once signed in, the app takes over from here (see App.tsx). */
export function LoginPage() {
  // A focused field on a phone opens the keyboard over the page straight away.
  const wide = useMediaQuery('(min-width: 1024px)')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string>()
  // Another User's data is still on this browser, so this sign-in was refused.
  const [otherAccount, setOtherAccount] = useState<OtherAccountError>()
  const [removed, setRemoved] = useState(false)
  const [busy, setBusy] = useState(false)
  // The cloud ended this browser's session while the app was open or starting.
  const wasSignedOut = useSyncStatus().state === 'signedOut'
  const passwordRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    document.title = 'Log in · Lernzeit'
    // The landing page may have been scrolled down when Log in was pressed.
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    // Once the confirmation is gone: while it is open nothing behind it takes focus.
    if (removed) submitRef.current?.focus()
  }, [removed])

  const submit = async (dataIsMine = false) => {
    setBusy(true)
    setError(undefined)
    setOtherAccount(undefined)
    setRemoved(false)
    try {
      await signIn(email, password, undefined, { dataIsMine })
    } catch (err) {
      if (err instanceof OtherAccountError) return setOtherAccount(err)
      setError(failureMessage(err))
      // Ready to type it again; the phone's keyboard stays away until a tap.
      if (wide) passwordRef.current?.select()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login relative isolate flex min-h-dvh animate-fade-in flex-col bg-[#22302a] lg:flex-row">
      <LoginSlides />
      <div className="relative -mt-7 flex shrink-0 flex-col rounded-t-[28px] bg-main px-6 pt-7 pb-[calc(24px+env(safe-area-inset-bottom))] lg:mt-0 lg:w-115 lg:rounded-none lg:px-12 lg:py-8">
        <div className="-ml-2 hidden items-center justify-between lg:flex">
          <Logo large />
          <AboutLink className="text-muted hover:text-ink" />
        </div>
        <div className="flex flex-1 items-center justify-center lg:py-9">
          <form
            className="flex w-full max-w-90 flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (!busy) void submit()
            }}
          >
            <div className="flex flex-col gap-1.5 pb-2">
              <h1 className="text-[24px] leading-tight font-semibold tracking-[-0.025em] lg:text-[28px]">Welcome back</h1>
              <p className="text-body text-muted">{wasSignedOut ? 'Your session has ended. Sign in again to carry on; nothing here is lost.' : 'Sign in to carry on learning.'}</p>
            </div>
            <Field label="Email" htmlFor="login-email">
              <Input
                id="login-email"
                name="email"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                autoFocus={wide}
                required
                className={fieldSize}
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setError(undefined)
                  setOtherAccount(undefined)
                }}
              />
            </Field>
            <Field label="Password" htmlFor="login-password" error={
                error ? (
                  <span role="alert" className="flex items-start gap-1.5 pt-0.5 text-small">
                    <CircleAlert size={15} strokeWidth={1.8} aria-hidden className="mt-px shrink-0" />
                    {error}
                  </span>
                ) : undefined
              }>
              <div className="relative">
                <Input
                  ref={passwordRef}
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(error)}
                  className={clsx(fieldSize, 'pr-12')}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setError(undefined)
                  }}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-img text-muted transition-colors hover:text-ink"
                >
                  {showPassword ? <EyeOff size={18} strokeWidth={1.7} /> : <Eye size={18} strokeWidth={1.7} />}
                </button>
              </div>
            </Field>
            {otherAccount && (
              <OtherAccountNotice
                refused={otherAccount}
                busy={busy}
                onMine={() => void submit(true)}
                onRemoved={() => {
                  setOtherAccount(undefined)
                  setRemoved(true)
                }}
              />
            )}
            <p role="status" className="text-small text-ink-2 empty:hidden">
              {removed && 'The data is removed. You can sign in now.'}
            </p>
            <Button ref={submitRef} type="submit" variant="primary" size="lg" className="mt-2 h-12! w-full rounded-full! bg-login! text-on-login! hover:bg-login-hover! disabled:opacity-80!" disabled={busy}>
              {busy && <LoaderCircle size={16} strokeWidth={2} aria-hidden className="animate-spin" />}
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
            <p className="text-center text-small text-muted">
              No account yet?{' '}
              <Link to="/welcome#account" className="inline-block py-1 font-medium text-ink underline underline-offset-3">
                How to get one
              </Link>
            </p>
          </form>
        </div>
        <p className="hidden text-chip text-muted lg:block">Your library syncs with your own Lernzeit cloud.</p>
      </div>
    </main>
  )
}
