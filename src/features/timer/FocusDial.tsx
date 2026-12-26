import type { CSSProperties, ReactNode } from 'react'
import clsx from 'clsx'

const C = 160
const RING = 124
const LENGTH = 2 * Math.PI * RING

/** A watch's bezel: 60 marks, the longer ones every five. */
const MARKS = Array.from({ length: 60 }, (_, i) => {
  const long = i % 5 === 0
  const angle = (i * Math.PI) / 30
  const at = (r: number) => [C + r * Math.sin(angle), C - r * Math.cos(angle)].map((n) => n.toFixed(2))
  const [x1, y1] = at(long ? 142 : 146)
  const [x2, y2] = at(152)
  return { i, long, x1, y1, x2, y2 }
})

/**
 * The timer's dial. Its ring fills clockwise and is full when the session, or the day's goal, is done.
 * The bezel around it counts the seconds of the running minute. The time itself is in the middle, in
 * figures, so the dial never has to be read like a clock.
 */
export function FocusDial({ share, seconds, state, style, label, children }: { share: number; /** 0 to 59, or undefined while nothing runs. */ seconds?: number; state: 'idle' | 'running' | 'paused'; /** Brings the topic's colours (topicVars). */ style?: CSSProperties; label: string; children: ReactNode }) {
  const moving = state === 'running'
  const angle = share * 2 * Math.PI
  return (
    <div className="relative aspect-square w-full max-w-85" style={style}>
      <svg viewBox="0 0 320 320" role="img" aria-label={label} className="size-full">
        {MARKS.map(({ i, long, ...line }) => {
          const now = seconds === i
          return (
            <line
              key={i}
              {...line}
              strokeLinecap="round"
              strokeWidth={now ? 3.5 : long ? 2.5 : 1.75}
              className={clsx(now ? 'stroke-clock-red' : seconds !== undefined && i < seconds ? 'stroke-muted' : 'stroke-line-strong', !moving && 'opacity-70')}
            />
          )
        })}
        <circle cx={C} cy={C} r={RING} fill="none" strokeWidth="14" className="stroke-track" />
        {share > 0 && (
          <g className={clsx('transition-opacity duration-300', state === 'paused' && 'opacity-45')}>
            <circle
              cx={C}
              cy={C}
              r={RING}
              fill="none"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${LENGTH} ${LENGTH}`}
              strokeDashoffset={LENGTH * (1 - share)}
              transform={`rotate(-90 ${C} ${C})`}
              className="stroke-(--t-dot) transition-[stroke-dashoffset] duration-1000 ease-linear"
            />
            {share < 1 && <circle cx={C + RING * Math.sin(angle)} cy={C - RING * Math.cos(angle)} r="3" className="fill-main transition-[cx,cy] duration-1000 ease-linear" />}
          </g>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 px-14 text-center">{children}</div>
    </div>
  )
}
