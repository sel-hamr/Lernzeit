import { useEffect, useEffectEvent, useState } from 'react'
import clsx from 'clsx'
import { formatTimer } from '@lernzeit/core/time'

const RING = 92
const LENGTH = 2 * Math.PI * RING

/**
 * The seconds left, in figures inside a ring that empties. It waits, full, unless `running`, and
 * calls `onEnd` once at zero. A new countdown needs a new `key`.
 */
export function TakeTimer({ seconds, running, onEnd }: { seconds: number; running: boolean; onEnd?: () => void }) {
  const [left, setLeft] = useState(seconds)
  const ended = useEffectEvent(() => onEnd?.())

  useEffect(() => {
    if (!running) return
    const end = Date.now() + seconds * 1000
    const interval = setInterval(() => {
      const now = Math.max(0, (end - Date.now()) / 1000)
      setLeft(now)
      if (now > 0) return
      clearInterval(interval)
      ended()
    }, 200)
    return () => clearInterval(interval)
  }, [seconds, running])

  const shown = formatTimer(Math.ceil(left) * 1000)
  return (
    <div role="timer" aria-label={`${Math.ceil(left)} seconds left`} className="relative mx-auto size-44 sm:size-52">
      <svg viewBox="0 0 200 200" aria-hidden className="size-full -rotate-90">
        <circle cx="100" cy="100" r={RING} fill="none" strokeWidth="8" className="stroke-track" />
        {left > 0 && (
          <circle
            cx="100"
            cy="100"
            r={RING}
            fill="none"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={LENGTH}
            strokeDashoffset={LENGTH * (1 - left / seconds)}
            className="stroke-sage-bar transition-[stroke-dashoffset] duration-200 ease-linear"
          />
        )}
      </svg>
      <div aria-hidden className={clsx('absolute inset-0 flex items-center justify-center text-[44px] font-medium tracking-[-0.03em] tabular-nums sm:text-[52px]', !running && 'text-muted')}>
        {shown}
      </div>
    </div>
  )
}
