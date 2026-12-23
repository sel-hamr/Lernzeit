import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { useFeedback } from '@/components/ui/feedback'
import { useLanguage, useSettings } from '@/data/hooks'
import { speak, voiceOptions } from '@/data/voice'
import { cannotSpeakMessage, speechSupported } from '@/lib/speech'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { SpeechMaterial } from '@lernzeit/core/openRouterVoices'

/**
 * Speech that plays by itself, such as a word on reveal: in the page's Learning language at the speed
 * from Settings. It stays silent when the device has no voice for the language.
 */
export function useAutoSay(): (text: string) => void {
  const settings = useSettings()
  const { code } = useLanguage()
  const voice = settings.voices[code]
  const rate = settings.speechRate
  return useCallback((text: string) => void speak(text, { language: code, voiceURI: voice, rate }), [code, voice, rate])
}

/** The id of a language's voice in Settings, so links such as /settings#voice-fr open on it. */
export const voiceFieldId = (code: LanguageCode) => `voice-${code}`

/**
 * What a speaker button does: reads text in the page's Learning language, at the speed from
 * Settings unless `rate` is given. With no voice for that language it says so, with a link to the
 * voice in Settings; a browser that cannot speak at all gets no link, as no voice would help.
 * Sentences pass `material` 'sentence', so their OpenRouter audio is not kept in the cloud.
 */
export function useSay(material: SpeechMaterial = 'library'): (text: string, rate?: number) => void {
  const settings = useSettings()
  const { code } = useLanguage()
  const { toast } = useFeedback()
  const navigate = useNavigate()
  return useCallback(
    (text: string, rate?: number) => {
      const opts = { ...voiceOptions(settings, code), material }
      void speak(text, rate === undefined ? opts : { ...opts, rate }).then((spoken) => {
        if (spoken) return
        if (speechSupported()) toast(cannotSpeakMessage(code), { action: { label: 'Settings', onClick: () => void navigate(`/settings#${voiceFieldId(code)}`) } })
        else toast(cannotSpeakMessage(code))
      })
    },
    [settings, code, material, toast, navigate],
  )
}
