# Voices on Android

The Android app reads each Learning language with one of the phone's own voices (expo-speech), chosen per language, as the web does with the browser's ([voice.md](voice.md)). No server, key or account. The rules are in [languages.md](languages.md#voices).

## Where things live

| Part | File | Job |
|---|---|---|
| Choosing a voice | [packages/core/src/voices.ts](../packages/core/src/voices.ts) | Which phone voice reads a language and the message when there is none. Shared with the web |
| Speaking | [mobile/src/speech.ts](../mobile/src/speech.ts) | `speak`, `stopSpeaking`, `sayOptions`, the phone's voice list, and `useSay` for speaker buttons |
| Settings | [mobile/src/settings/groups.tsx](../mobile/src/settings/groups.tsx) | Settings → Audio: a *German voice*, *French voice* and *English voice* row, the speed, and a test of the current language's voice |
| Thorsten's leftovers | [mobile/src/removeThorsten.ts](../mobile/src/removeThorsten.ts) | Run at every start from `app/_layout.tsx` |

## How it works

1. **The choice.** The device setting `voices` holds one voice name per Learning language, as on the web; none means automatic. The speed is one value for all of them.
2. **The voice list** comes from `Speech.getAvailableVoicesAsync()`, once a session. Settings asks again when it opens, and `speak` asks again before it decides a language has no voice, so a voice installed meanwhile is found.
3. **Automatic** picks the language's own variant (`en-US` for English), then the phone's default voice for it (Google's engine names it `fr-FR-language`), then voices that work offline before those that need the internet.
4. **What expo-speech gets.** `expo-speech` 58 builds its locale with `Locale.Builder().setLanguage(tag)`, which throws on a tag such as `de-DE`, and then speaks in the phone's own language. So `speak` passes the bare code (`de`, `fr`, `en`) and the voice's name.
5. **No voice for a language.** Nothing is read. A speaker button shows "No French voice on this device" with a Settings button; audio that plays by itself (on reveal, in listening mode, after a grammar answer) stays silent through `useAutoSay`, and the story player stops. Speech stopped while the voice list loads says nothing either.

## Tried on the emulator

Pixel 6 Pro emulator, Google's speech engine, the phone in English, through Expo Go (2026-12-23). The engine's own log (`GoogleTTSServiceImpl: Synthesis request for locale …`) shows what was read:

| Call | The engine read it as |
|---|---|
| Before: `language: 'fr-FR'` | `eng-USA`, `en-US-language`: French text in the English voice |
| Before: `language: 'de-DE'` | `eng-USA`, `en-US-language` |
| Now: `language: 'de'`, voice `de-DE-language` | `deu-DEU` |
| Now: `language: 'fr'`, voice `fr-FR-language` | `fra-FRA` |
| Now: `language: 'en'`, voice `en-US-language` | `eng-USA` |
| Now: `language: 'en'`, voice `en-us-x-tpf-local` | `eng-USA`, that voice |

The phone listed 473 voices: 9 German, 20 French and 51 English. The no-voice message was shown as an alert there too.

## Thorsten is gone

The offline Thorsten voice (sherpa-onnx through `react-native-sherpa-onnx`, 67 MB) was removed with its build plugin and the R8 rule its WorkManager needed. At every start `removeThorsten` deletes `<documents>/voices/` (the model) and `<cache>/voice-clips/` (its clips), and rewrites the device settings without `voiceEngine` and `voiceURI`. The old `voiceURI` becomes the German voice, so a User who had Thorsten on gets the phone voice.

## Limits

- **Which voices exist depends on the phone** and its speech engine. More come from Android's text-to-speech settings.
- **Voice names are the engine's ids** (`de-de-x-nfh-local`), as Android gives them.
- **Not tried on a real phone**, and the Settings screen itself was not opened on the emulator (Expo Go cannot load the full app); its rows are covered by tests.
