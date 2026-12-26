import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight, Ear, Play, VolumeX } from 'lucide-react'
import { KeepLanguage } from '@/app/learningLanguage'
import { Button } from '@/components/ui/Button'
import { buttonClass } from '@/components/ui/buttonClass'
import { EmptyState, PageHeader, Section } from '@/components/ui/primitives'
import { voiceFieldId } from '@/components/useSay'
import { useLanguage, useLearningText } from '@/data/hooks'
import { useLocalResults } from '@/data/localProgress'
import { cannotSpeakMessage, speechSupported } from '@/lib/speech'
import { contrastsOf, ROUND_TRIALS, soundShare, suggestContrast, type SoundContrast, type SoundResult } from '@lernzeit/core/soundPairs'
import { SoundRound } from './SoundRound'
import { useSoundVoices } from './useSoundVoices'

/** Telling apart words that differ in one sound: pick two sounds, then a round of hearing them. */
export default function SoundsPage() {
  const [contrast, setContrast] = useState<SoundContrast>()
  const [round, setRound] = useState(0)
  if (!contrast) return <Contrasts onStart={setContrast} />
  return (
    <KeepLanguage language={contrast.language}>
      <SoundRound key={round} contrast={contrast} onExit={() => setContrast(undefined)} onAgain={() => setRound((r) => r + 1)} />
    </KeepLanguage>
  )
}

function Contrasts({ onStart }: { onStart: (contrast: SoundContrast) => void }) {
  const { code } = useLanguage()
  const results = useLocalResults<SoundResult>('sounds', code)
  const { voices, loading, needInternet } = useSoundVoices(code)
  const header = <PageHeader title="Sounds" subtitle="Hear a word, then pick which of two it was" />

  if (loading || !results) return <div className="h-60" aria-busy="true" />
  if (!voices.length) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Section>
          <NoVoice needInternet={needInternet} />
        </Section>
      </div>
    )
  }

  const contrasts = contrastsOf(code)
  const suggested = suggestContrast(contrasts, results)
  return (
    <div className="flex flex-col gap-5">
      {header}
      {suggested && (
        <Section className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="text-small text-muted">{Object.keys(results).length ? 'Practise this next' : 'Start here'}</span>
            <h2 className="text-title font-semibold">{suggested.title}</h2>
            <span className="text-small text-muted">
              <Example contrast={suggested} /> · {ROUND_TRIALS} short questions
            </span>
          </div>
          <Button variant="primary" size="lg" icon={<Play size={16} strokeWidth={1.8} />} onClick={() => onStart(suggested)} className="max-sm:w-full">
            Start
          </Button>
        </Section>
      )}
      <Section aria-label="All sounds" className="overflow-hidden">
        <ul className="divide-y divide-line">
          {contrasts.map((contrast) => {
            const share = soundShare(results[contrast.id])
            return (
              <li key={contrast.id}>
                <button type="button" onClick={() => onStart(contrast)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-soft focus-visible:-outline-offset-2 sm:px-5">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-body font-medium">{contrast.title}</span>
                    <span className="text-small text-muted">
                      <Example contrast={contrast} />
                    </span>
                  </span>
                  <span className="shrink-0 text-small text-muted tabular-nums">{share === undefined ? 'Not tried' : `${Math.round(share * 100)}% right`}</span>
                  <ChevronRight size={16} strokeWidth={1.8} aria-hidden className="shrink-0 text-muted" />
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
      {voices.length === 1 && <p className="text-small text-muted">Only one voice on this device</p>}
    </div>
  )
}

/** "Bruder / Brüder": the first pair of a contrast. */
function Example({ contrast }: { contrast: SoundContrast }) {
  const learning = useLearningText()
  return (
    <bdi {...learning}>
      {contrast.training[0][0].text} / {contrast.training[0][1].text}
    </bdi>
  )
}

/** Why there is nothing to hear, and where to get a voice. */
export function NoVoice({ needInternet }: { needInternet: boolean }) {
  const { code, name } = useLanguage()
  if (needInternet) {
    return (
      <EmptyState icon={<VolumeX size={20} strokeWidth={1.6} />} title="Your voices need the internet">
        Connect to the internet to practise sounds.
      </EmptyState>
    )
  }
  return (
    <EmptyState
      icon={<Ear size={20} strokeWidth={1.6} />}
      title={cannotSpeakMessage(code)}
      action={
        speechSupported() && (
          <Link to={`/settings#${voiceFieldId(code)}`} className={buttonClass({ variant: 'primary' })}>
            Voice settings
          </Link>
        )
      }
    >
      {speechSupported() ? `Sounds needs a ${name} voice to say the words. Add one to your device, then open this page again.` : 'Try another browser to practise sounds.'}
    </EmptyState>
  )
}
