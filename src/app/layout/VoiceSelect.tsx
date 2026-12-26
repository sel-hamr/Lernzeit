import { AudioLines, ChevronDown } from 'lucide-react'
import { updateSettings } from '@/db/db'
import { useLanguage, useSettings, useVoices } from '@/data/hooks'
import { useOpenRouterVoices } from '@/data/openRouterVoices'
import { stopSpeaking } from '@/data/voice'
import { shortVoiceName } from '@/lib/speech'
import { OPENROUTER_CHOICE, openRouterOptionLabel, openRouterVoiceName } from '@lernzeit/core/openRouterVoices'
import { chooseVoice } from '@lernzeit/core/voices'

/** The same choice of voice as in Settings, from any page, for the current Learning language. */
function useVoiceSelect() {
  const settings = useSettings()
  const language = useLanguage()
  const voices = useVoices(language.code)
  const openRouter = useOpenRouterVoices()[language.code]

  // Nothing to choose: the browser has no voice of this language, or picks its one voice.
  if (voices.length === 0 && !openRouter) return null

  const value = settings.voices[language.code] ?? ''
  const cloudLabel = openRouterOptionLabel(value, openRouter)
  const picked = voices.find((v) => v.voiceURI === value)
  const display = value === OPENROUTER_CHOICE ? (openRouter ? openRouterVoiceName(openRouter) : 'OpenRouter') : picked ? shortVoiceName(picked.name) : 'Automatic'

  const choose = (next: string) => {
    if (next === value) return
    stopSpeaking()
    void updateSettings({ voices: chooseVoice(settings.voices, language.code, next) })
  }

  const options = (
    <>
      <option value="">Automatic</option>
      {cloudLabel && <option value={OPENROUTER_CHOICE}>{cloudLabel}</option>}
      {voices.map((v) => (
        <option key={v.voiceURI} value={v.voiceURI}>
          {v.name} ({v.lang})
        </option>
      ))}
    </>
  )
  return { label: `${language.name} voice`, value, display, choose, options }
}

/** A native select laid over the row, so phones open their own picker. */
function Overlay({ voice }: { voice: NonNullable<ReturnType<typeof useVoiceSelect>> }) {
  return (
    <select
      aria-label={voice.label}
      value={voice.value}
      onChange={(e) => voice.choose(e.target.value)}
      className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
    >
      {voice.options}
    </select>
  )
}

export function SidebarVoiceSelect() {
  const voice = useVoiceSelect()
  if (!voice) return null
  return (
    <div title={voice.label} className="relative flex h-7.5 items-center gap-2.5 rounded-img px-2.5 text-small text-ink-2 transition-colors hover:bg-track/60 hover:text-ink pointer-coarse:h-10 max-md:h-11 max-md:text-body">
      <AudioLines size={16} strokeWidth={1.7} aria-hidden className="max-md:size-4.5" />
      <span className="flex-1">Voice</span>
      <span className="flex min-w-0 items-center gap-1 text-chip text-muted">
        <span className="truncate">{voice.display}</span>
        <ChevronDown size={13} strokeWidth={2} className="shrink-0" aria-hidden />
      </span>
      <Overlay voice={voice} />
    </div>
  )
}
