# Voices

Every speaker button reads text in its Learning language with one of the browser's own voices, chosen per language. No server, key or account. The rules are in [languages.md](languages.md#voices); the Android app works the same way ([android-voice.md](android-voice.md)).

## Where things live

| Part | File | Job |
|---|---|---|
| Choosing a voice | [packages/core/src/voices.ts](../packages/core/src/voices.ts) | Which device voice reads a language, the message when there is none, and reading the old settings. Shared with Android |
| Speaking | [src/data/voice.ts](../src/data/voice.ts) | `speak`, `stopSpeaking`, `voiceOptions`, and `removeThorsten`, run at every start |
| Speaker buttons | [src/components/useSay.ts](../src/components/useSay.ts) | `useSay`: speaks in the page's Learning language, or says there is no voice, with a link to Settings |
| Browser voice | [src/lib/speech.ts](../src/lib/speech.ts) | `speechSynthesis`: the voices of a language, and `browserSpeak` |
| Settings | [src/features/settings/VoiceField.tsx](../src/features/settings/VoiceField.tsx) | A *German voice*, *French voice* and *English voice* field, each with a test button. `/settings#voice-fr` opens on French's |
| Sidebar | [src/app/layout/VoiceSelect.tsx](../src/app/layout/VoiceSelect.tsx) | The same choice, for the current Learning language |

## How it works

1. **The choice.** The setting `voices` holds one voice per Learning language (`{ de, fr, en }`, each a `voiceURI`), on the device only. None means automatic. The speed (`speechRate`) is one value for all of them.
2. **Which voice speaks.** The chosen voice while the browser has it, else the first voice of that language: its own variant first (`en-US` for English, so British voices stay a choice), then voices on the device before remote ones.
3. **No voice for a language.** Text is never read with another language's voice. `speak` says nothing and resolves `false`. A speaker button then shows "No French voice on this device" with a link to that voice in Settings, or "Speech is not supported in this browser" when the browser cannot speak at all. Audio that plays by itself (on reveal, in listening mode, after a grammar answer) stays silent, through `useAutoSay`. Speech stopped or replaced while the voices load says nothing either.
4. **Voices load late.** Chrome lists its voices only after the page asked once, so `speak` waits up to a second for them before deciding there is none.

## Thorsten is gone

The offline Thorsten voice (Piper, 63 MB) was removed with its libraries (`@mintplex-labs/piper-tts-web`, `onnxruntime-web`, `@diffusionstudio/piper-wasm`). At every start `removeThorsten` deletes what it left:

- the model, in the origin private file system (`piper/`);
- its runtime in the service worker's `voice-runtime` cache;
- its saved clips in the `clips` table (keys starting `de_DE-thorsten-medium:`);
- the settings `voiceEngine` and `voiceURI`. The old `voiceURI` becomes the German voice, so a User who had Thorsten on gets the browser voice they had before, or the automatic one.

`voiceEngine` and `voiceURI` stay in `DEVICE_SETTING_KEYS`, so an old backup that has them never sends them to the synced settings. Today's backups write `voices` instead.

## Limits

- **Which voices exist depends on the device.** Windows lists Hortense, Julie and Paul for French only when French is installed; Chrome adds Google's voices, which need the internet. A User adds a language in the system's language settings.
- **Firefox and Safari** were not tried.
