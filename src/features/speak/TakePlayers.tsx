import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ProgressBar } from '@/components/ui/primitives'
import { stopSpeaking } from '@/data/voice'
import type { Take } from '@lernzeit/core/speakRounds'
import { count } from '@lernzeit/core/text'

/** The first and the last take beside each other. One plays at a time. */
export function TakePlayers({ takes }: { takes: Take[] }) {
  const shown = takes.length > 1 ? [0, takes.length - 1] : [0]
  const [playing, setPlaying] = useState<number | null>(null)
  return (
    <div className={shown.length > 1 ? 'grid grid-cols-2 gap-3' : 'mx-auto grid w-full max-w-64'}>
      {shown.map((i) => (
        <TakePlayer key={i} name={`Take ${i + 1}`} take={takes[i]} playing={playing === i} onPlaying={(on) => setPlaying((current) => (on ? i : current === i ? null : current))} />
      ))}
    </div>
  )
}

/** Its own play button: a browser's recording does not say how long it is, so the built-in player shows no length. */
function TakePlayer({ name, take, playing, onPlaying }: { name: string; take: Take; playing: boolean; onPlaying: (on: boolean) => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [at, setAt] = useState(0)

  // The other take was started, or this one stopped.
  useEffect(() => {
    if (!playing) audio.current?.pause()
  }, [playing])

  const toggle = () => {
    if (playing) return onPlaying(false)
    stopSpeaking()
    onPlaying(true)
    void audio.current?.play().catch(() => onPlaying(false))
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-section border border-line bg-soft px-3 py-4 text-center">
      <div>
        <div className="text-body font-medium">{name}</div>
        <div className="text-small text-muted tabular-nums">{count(take.seconds, 'second')}</div>
      </div>
      {take.url ? (
        <>
          <Button variant="outline" iconOnly className="size-14" aria-label={`${playing ? 'Pause' : 'Play'} ${name.toLowerCase()}`} onClick={toggle}>
            {playing ? <Pause size={22} strokeWidth={1.8} /> : <Play size={22} strokeWidth={1.8} className="translate-x-px" />}
          </Button>
          <ProgressBar value={at / take.seconds} label={`${name} played`} className="w-full" />
          <audio
            ref={audio}
            src={take.url}
            onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
            onEnded={() => {
              setAt(0)
              onPlaying(false)
            }}
          />
        </>
      ) : (
        <p className="text-small text-muted">Not recorded</p>
      )}
    </div>
  )
}
