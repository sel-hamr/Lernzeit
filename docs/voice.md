# Voices

Every speaker button reads text in its Learning language with one of the browser's own voices, chosen per language, or with an OpenRouter voice when the cloud offers one and the User picks it. The rules are in [languages.md](languages.md#voices); the Android app works the same way ([android-voice.md](android-voice.md)).

## Where things live

| Part | File | Job |
|---|---|---|
| Choosing a voice | [packages/core/src/voices.ts](../packages/core/src/voices.ts) | Which device voice reads a language, the message when there is none, and reading the old settings. Shared with Android |
| Speaking | [src/data/voice.ts](../src/data/voice.ts) | `speak` (an OpenRouter clip or the browser voice), `stopSpeaking`, `voiceOptions`, and `removeThorsten`, run at every start |
| Speaker buttons | [src/components/useSay.ts](../src/components/useSay.ts) | `useSay`: speaks in the page's Learning language, or says there is no voice, with a link to Settings. Sentences call `useSay('sentence')` |
| OpenRouter, shared | [packages/core/src/openRouterVoices.ts](../packages/core/src/openRouterVoices.ts) | The choice value `openrouter`, the limits, a clip's voice name, the pickers' OpenRouter option, what Settings says, and asking the cloud for its voices and for a clip once. Shared with Android and the Worker |
| OpenRouter, web | [src/data/openRouterVoices.ts](../src/data/openRouterVoices.ts) | `offeredVoices` (asked from the cloud, kept in `meta.openRouterVoices` for offline) and `openRouterClip` |
| Saved clips | [src/data/clips.ts](../src/data/clips.ts) | The `clips` table: OpenRouter's audio on this device, at most 100 MB, least recently played dropped first |
| OpenRouter, cloud | [worker/src/voices.ts](../worker/src/voices.ts) | `GET /api/voices` and `POST /api/voices/speech`: asks OpenRouter with the owner's key, keeps Library audio, counts each User's day |
| Browser voice | [src/lib/speech.ts](../src/lib/speech.ts) | `speechSynthesis`: the voices of a language, and `browserSpeak` |
| Settings | [src/features/settings/VoiceField.tsx](../src/features/settings/VoiceField.tsx) | A *German voice*, *French voice* and *English voice* field, each with a test button. `/settings#voice-fr` opens on French's |
| Sidebar | [src/app/layout/VoiceSelect.tsx](../src/app/layout/VoiceSelect.tsx) | The same choice, for the current Learning language |

## How it works

1. **The choice.** The setting `voices` holds one voice per Learning language (`{ de, fr, en }`, each a `voiceURI`), on the device only. None means automatic. The speed (`speechRate`) is one value for all of them.
2. **Which voice speaks.** The chosen voice while the browser has it, else the first voice of that language: its own variant first (`en-US` for English, so British voices stay a choice), then voices on the device before remote ones.
3. **No voice for a language.** Text is never read with another language's voice. `speak` says nothing and resolves `false`. A speaker button then shows "No French voice on this device" with a link to that voice in Settings, or "Speech is not supported in this browser" when the browser cannot speak at all. Audio that plays by itself (on reveal, in listening mode, after a grammar answer) stays silent, through `useAutoSay`. Speech stopped or replaced while the voices load says nothing either.
4. **Voices load late.** Chrome lists its voices only after the page asked once, so `speak` waits up to a second for them before deciding there is none.

## OpenRouter voices

1. **What is offered.** `GET /api/voices` names the model and voice of each language the owner set ([cloud.md](cloud.md#openrouter-voices)). With no key, no model, or no voice for a language, it is not offered. The app asks once a page load, and Settings asks again when it opens; the answer is kept in `meta.openRouterVoices`, so saved clips play offline. Signed out, or with no cloud account, nothing is offered.
2. **The choice.** Picking *OpenRouter · Klaus* in a language's voice field (or the sidebar) stores `openrouter` as that language's voice. While it stays chosen but is no longer offered (signed out, or the owner removed the voice), both pickers still show *OpenRouter*, and the browser voice reads. Settings shows, under the fields, that the text read is sent to OpenRouter, an outside service, through the User's Lernzeit cloud.
3. **Speaking.** `speak` looks for a saved clip in `clips`, keyed `openrouter/<model>/<voice>/<language>:<text>`. The language is in the key, so a word spelled the same in two languages ("Restaurant") is two clips even if both use one voice. Without one it asks `POST /api/voices/speech` and saves the MP3 it gets. The clip plays at the speed from Settings, with its pitch kept.
4. **In the cloud.** The Worker keeps Library audio in D1 (`blobs`, partition `*voices`), keyed by a hash of the model, voice, language and text, so it is made once for every User; a new model or voice is made again when someone plays it. Sentences send `library: false`, and their audio is kept only on the device.
5. **The limit.** Each User may have 20,000 characters of new audio made a day (UTC); audio the cloud already keeps costs nothing. One request reads at most 2,000 characters. The count is in D1 (`speech_usage`), and characters spent on audio OpenRouter did not make are given back.
6. **When it cannot.** No internet, OpenRouter failing or slower than 30 seconds, the limit reached, text over 2,000 characters, or a clip the browser will not play: the browser voice of that language reads instead. With no browser voice either, the usual "No French voice on this device" shows.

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
- **No OpenRouter voice was listened to** or called from a deployed app; the tests answer for the cloud and OpenRouter.
