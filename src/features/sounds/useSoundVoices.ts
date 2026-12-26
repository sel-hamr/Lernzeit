import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useVoices } from '@/data/hooks'
import { soundVoices, type SoundVoice } from '@lernzeit/core/soundPairs'
import type { LanguageCode } from '@lernzeit/core/languages'

/** Browsers list their voices a moment after the page asks. */
const VOICES_WAIT_MS = 1000

function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('online', onChange)
      window.addEventListener('offline', onChange)
      return () => {
        window.removeEventListener('online', onChange)
        window.removeEventListener('offline', onChange)
      }
    },
    () => navigator.onLine,
  )
}

/** The voices a round of a language may use now. `needInternet`: there are some, but none that works offline. */
export function useSoundVoices(code: LanguageCode): { voices: SoundVoice[]; loading: boolean; needInternet: boolean } {
  const browser = useVoices(code)
  const online = useOnline()
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), VOICES_WAIT_MS)
    return () => clearTimeout(id)
  }, [])
  return useMemo(() => {
    const all = browser.map((v) => ({ id: v.voiceURI, name: v.name, lang: v.lang, local: v.localService }))
    const voices = soundVoices(all, code, online)
    return { voices, loading: !all.length && !waited, needInternet: !voices.length && all.length > 0 }
  }, [browser, code, online, waited])
}
