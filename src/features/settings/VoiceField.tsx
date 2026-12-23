import { Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Select } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { updateSettings } from '@/db/db'
import { useSettings, useVoices } from '@/data/hooks'
import { speak, voiceOptions } from '@/data/voice'
import { LEARNING_LANGUAGES, type LearningLanguage } from '@lernzeit/core/languages'
import { chooseVoice, noVoiceMessage } from '@lernzeit/core/voices'
import { cannotSpeakMessage, speechSupported } from '@/lib/speech'
import { voiceFieldId } from '@/components/useSay'

/** One voice per Learning language, from the browser's own voices. */
export function VoiceFields() {
  return (
    <>
      {LEARNING_LANGUAGES.map((language) => (
        <VoiceField key={language.code} language={language} />
      ))}
    </>
  )
}

/** The voice that reads one Learning language: automatic, or one of the browser's voices of that language. */
function VoiceField({ language }: { language: LearningLanguage }) {
  const settings = useSettings()
  const voices = useVoices(language.code)
  const { toast } = useFeedback()
  const id = voiceFieldId(language.code)

  const choose = (voiceURI: string) => void updateSettings({ voices: chooseVoice(settings.voices, language.code, voiceURI) })
  const test = () =>
    void speak(language.sample, voiceOptions(settings, language.code)).then((spoken) => {
      if (!spoken) toast(cannotSpeakMessage(language.code))
    })

  const hint = !speechSupported()
    ? `${cannotSpeakMessage(language.code)}.`
    : !voices.length
      ? `${noVoiceMessage(language.code)}. Your system's language settings can add one.`
      : undefined

  return (
    <div id={id} className="scroll-mt-20">
      <Field label={`${language.name} voice`} htmlFor={`${id}-select`} hint={hint}>
        <div className="flex gap-2">
          <Select id={`${id}-select`} className="flex-1" value={settings.voices[language.code] ?? ''} disabled={!voices.length} onChange={(e) => choose(e.target.value)}>
            <option value="">Automatic</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </Select>
          <Button variant="outline" iconOnly aria-label={`Test the ${language.name} voice`} onClick={test}>
            <Volume2 size={17} strokeWidth={1.8} />
          </Button>
        </div>
      </Field>
    </div>
  )
}
