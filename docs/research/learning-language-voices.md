# Voices for French and English

Research for [issue 70](https://github.com/sel-hamr/Lernzeit/issues/70), part of the map in [issue 65](https://github.com/sel-hamr/Lernzeit/issues/65). Read on 2026-12-21 at commit `382f44c`. Nothing was downloaded, run or listened to: sizes and hashes come from the Hugging Face and GitHub APIs, behaviour from source code.

## Short answer

- **Offline voices exist for both languages, in files the current engines are built for.** Best fits on paper: `fr_FR-siwis-medium` for French, `en_US-kristin-medium` (American) or `en_GB-cori-medium` (British) for English. Each is about 63 MB on the web and 67 MB on Android, like Thorsten.
- **No new library is needed, but the voice code is written for one voice.** Both apps need a voice id per language in place of the Thorsten constants, and the engine must be reloaded when the voice changes.
- **Browser and phone voices cover French and English wherever the device has them.** The web needs its fixed `de-DE` made a parameter. Android has a real trap: `expo-speech` ignores tags such as `de-DE` or `fr-FR` (see [Phone voices](#phone-voices-android)).
- **No Arabic voice is needed.** Every speaker button speaks the Learning language, never a meaning.
- **One licence question is open.** The usual French voice, and today's Thorsten model, were fine-tuned from a voice whose data has a research-only licence (see [Licences](#licences)).

## Two copies of the Piper voices

The three sources no longer hold the same files:

| Source | Used by | State |
|---|---|---|
| [diffusionstudio/piper-voices](https://huggingface.co/diffusionstudio/piper-voices) ("mirror") | Web. `piper-tts-web` 1.0.5 builds its URLs from this fixed host and a fixed list of ids ([package](https://www.npmjs.com/package/@mintplex-labs/piper-tts-web), `HF_BASE` and `PATH_MAP` in `dist/piper-tts-web.js`) | Unchanged since 2024-07-05 |
| [sherpa-onnx `tts-models` release](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) | Android (`mobile/src/voice/thorsten.ts:14`) | Converted copies. The French archives are from 2025-12-05, the English ones from 2025 (`en_US-amy-medium`: April 2026) |
| [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) ("official") | Neither app | Many medium voices retrained since November 2026 ([history](https://huggingface.co/rhasspy/piper-voices/commits/main)) |

The retrained cards say "Requires Piper 1.5 or higher" ([siwis](https://huggingface.co/rhasspy/piper-voices/blob/main/fr/fr_FR/siwis/medium/MODEL_CARD)). Their configs add `vowel_clusters` and ids for joined vowels (`aɪ` = 161), a feature [added in Piper 1.5.0](https://github.com/OHF-Voice/piper1-gpl/blob/main/CHANGELOG.md). `piper-tts-web` never reads the config's id map; it takes ids from its own bundled phonemizer. **So treat retrained files as incompatible with the web app as it is.** The app cannot fetch them by accident, because the mirror did not change.

This also dates `docs/voice.md:45`, which says the mirror and the official repository serve the same Thorsten file. They no longer do: 63,201,294 bytes (SHA-256 `7e64762d8e51…`) against 63,221,984 (`fd270eb3d1eb…`).

## French Piper voices

| Voice id | Tier | Hz | Speakers | Mirror `.onnx` (web), bytes | Official `.onnx` today, bytes | sherpa archive (Android), bytes | Dataset licence, as the card states it | Mirror file trained from |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `fr_FR-gilles-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,094,350 | CC0 | ryan low |
| `fr_FR-mls-medium` | medium | 22,050 | 125 | 76,733,750 | same file | - | CC-BY 4.0 | **scratch** |
| `fr_FR-mls_1840-low` | low | 16,000 | 1 | 63,104,526 | - | - | CC BY 4.0 (mirror card) | ryan low |
| `fr_FR-siwis-low` | low | 16,000 | 1 | 28,130,791 | same file | 26,522,254 | CC-BY 4.0 | ryan low |
| `fr_FR-siwis-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,207,459 | CC-BY 4.0 | lessac medium |
| `fr_FR-tom-medium` | medium | 44,100 | 1 | 63,511,038 | same file | 67,202,955 | AGPLv3 | "See URL" |
| `fr_FR-upmc-medium` | medium | 22,050 | 2 | 76,733,615 | 76,753,841 (retrained) | 80,422,639 | CC BY-SA 4.0 | lessac medium |

"Same file" means equal size and SHA-256. A dash means the source does not have the voice. The licence is from the official card, or the mirror's where the voice is only there.

- **`fr_FR-siwis-medium`** is the closest match to Thorsten: one speaker, medium, on both platforms. CC-BY needs a credit.
- **`fr_FR-siwis-low`** is less than half the size (28 MB, 26.5 MB on Android), at 16 kHz.
- **`fr_FR-mls-medium`** is the only French voice whose card says it was trained from scratch, so the only one clear of the base-model question. Both apps would always use speaker 0 (reader `1840`): `piper-tts-web` fixes `speakerId = 0` and Android passes `sid: 0` (`mobile/src/voice/thorsten.ts:138`). It has no Android archive in the release. A converted copy exists as [separate files](https://huggingface.co/csukuangfj/vits-piper-fr_FR-mls-medium/tree/main) (76,733,879-byte model), which the current download code cannot use.
- **`fr_FR-upmc-medium`** would always speak as speaker 0, `jessica`.
- **`fr_FR-tom-medium`** is AGPLv3 and 44.1 kHz, so its clips take twice the space.
- The sherpa release also has `fr_FR-miro-high` (67,162,880 bytes) and three `fr_FR-tjiho-model*`. Its [miro page](https://huggingface.co/csukuangfj/vits-piper-fr_FR-miro-high) states CC BY-NC-SA 4.0 and says the voice "speaks very slowly" because of a training mistake. None of these are in the web library's list.

## English Piper voices

| Voice id | Tier | Hz | Speakers | Mirror `.onnx` (web), bytes | Official `.onnx` today, bytes | sherpa archive (Android), bytes | Dataset licence, as the card states it | Mirror file trained from |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `en_US-kristin-medium` | medium | 22,050 | 1 | 63,531,379 | same file | 67,259,230 | Public domain | **scratch** |
| `en_US-ljspeech-medium` | medium | 22,050 | 1 | 63,531,379 | same file | 67,169,893 | Public domain | **scratch** |
| `en_US-ljspeech-high` | high | 22,050 | 1 | 114,199,011 | same file | 115,817,679 | Public domain | **scratch** |
| `en_US-norman-medium` | medium | 22,050 | 1 | 63,531,379 | same file | 67,203,672 | Public domain | **scratch** |
| `en_US-john-medium` | medium | 22,050 | 1 | 63,531,379 | same file | 67,249,181 | Public domain | **kristin** |
| `en_US-bryce-medium` | medium | 22,050 | 1 | 63,531,379 | same file | 67,278,133 | Public domain | an "unreleased voice" |
| `en_GB-cori-medium` | medium | 22,050 | 1 | 63,531,379 | 63,221,984 (retrained) | 67,257,412 | Mirror: public domain. Official: CC BY 4.0 | **scratch** |
| `en_GB-cori-high` | high | 22,050 | 1 | 114,219,352 | same file | 115,574,061 | Public domain | **scratch** |
| `en_US-joe-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,169,394 | CC0 | lessac medium |
| `en_US-kathleen-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,118,360 | CC0 | ryan low |
| `en_US-kathleen-medium` | medium | 22,050 | 1 | - | 63,221,984 (new) | - | CC0 | - |
| `en_US-mike-medium` | medium | 22,050 | 1 | - | 63,221,984 (new) | - | CC0 | - |
| `en_US-reza_ibrahim-medium` | medium | 22,050 | 1 | - | 63,221,984 (new) | 67,214,755 | CC0 | - |
| `en_US-hifi_tts_92-medium` | medium | 22,050 | 1 | - | 63,221,984 (new) | - | CC BY 4.0 | - |
| `en_US-sam-medium` | medium | 22,050 | 1 | - | 63,221,984 (new) | 67,249,919 | Apache 2.0 | - |
| `en_US-libritts-high` | high | 22,050 | 904 | 136,673,811 | same file | 131,033,598 | CC BY 4.0 | **scratch** |
| `en_US-libritts_r-medium` | medium | 22,050 | 904 | 78,580,914 | same file | 82,038,311 | CC BY 4.0 | lessac medium |
| `en_GB-alba-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,212,349 | CC BY 4.0 | lessac medium |
| `en_GB-jenny_dioco-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,225,842 | "See URL" | lessac medium |
| `en_GB-northern_english_male-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,210,490 | CC-BY-SA 4.0 | lessac medium |
| `en_GB-southern_english_female-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,073,626 | CC-BY-SA 4.0 | ryan low |
| `en_GB-southern_english_female-medium` | medium | 22,050 | 28 | - | 76,807,091 (new) | 80,275,090 | CC-BY-SA 4.0 | - |
| `en_GB-vctk-medium` | medium | 22,050 | 109 | 76,952,753 | 76,972,979 (retrained) | 80,488,085 | CC BY 4.0 | lessac medium |
| `en_GB-aru-medium` | medium | 22,050 | 12 | 76,754,097 | 76,774,323 (retrained) | 80,309,222 | CC BY 4.0 | lessac medium |
| `en_US-arctic-medium` | medium | 22,050 | 18 | 76,766,385 | 76,786,611 (retrained) | 80,255,511 | CMU licence for 7 speakers, none stated for 11 | lessac medium |
| `en_US-amy-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,095,344 | "See URL" | ryan low |
| `en_US-amy-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,223,746 | "See URL" | lessac medium |
| `en_US-danny-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,107,780 | "See URL" | ryan low |
| `en_US-kusal-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,219,292 | "See URL" | lessac medium |
| `en_US-lessac-low` | low | 16,000 | 1 | 63,201,294 | same file | 67,097,098 | Lessac research licence | **scratch** |
| `en_US-lessac-medium` | medium | 22,050 | 1 | 63,201,294 | same file | 67,230,653 | Lessac research licence | **scratch** |
| `en_US-lessac-high` | high | 22,050 | 1 | 113,895,201 | same file | 115,545,841 | Lessac research licence | **scratch** |
| `en_US-ryan-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,100,179 | CC BY-NC-SA 4.0 | **scratch** |
| `en_US-ryan-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,213,100 | CC BY-NC-SA 4.0 | lessac medium |
| `en_US-ryan-high` | high | 22,050 | 1 | 120,786,792 | same file | 115,630,708 | CC BY-NC-SA 4.0 | **scratch** |
| `en_US-hfc_female-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,228,166 | CC BY-NC-SA 4.0 | lessac medium |
| `en_US-hfc_male-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,214,049 | CC BY-NC-SA 4.0 | lessac medium |
| `en_GB-semaine-medium` | medium | 22,050 | 4 | 76,737,711 | 76,757,937 (retrained) | 80,241,918 | CC BY-NC-SA 4.0 | lessac medium |
| `en_US-l2arctic-medium` | medium | 22,050 | 24 | 76,778,673 | 76,798,899 (retrained) | 80,314,104 | CC BY-NC 4.0 | lessac medium |
| `en_GB-alan-low` | low | 16,000 | 1 | 63,104,526 | same file | 67,086,942 | All rights reserved | ryan low |
| `en_GB-alan-medium` | medium | 22,050 | 1 | 63,201,294 | 63,221,984 (retrained) | 67,220,121 | All rights reserved | lessac medium |

Voices with a dash in the mirror column cannot be loaded by the web app. In the last column, a dash means there is no mirror file.

- **`en_US-kristin-medium`**: one female speaker, public-domain LibriVox recordings, trained from scratch, on both platforms, and the official file is still the same. The removed English pack used `en-US` (`src/languages/en/info.ts` at `69f84cc^`), so an American voice fits it.
- **`en_US-norman-medium`** and **`en_US-john-medium`**: male, with the same advantages (john is fine-tuned from kristin).
- **`en_US-ljspeech-medium`**: female, public domain, from scratch.
- **`en_GB-cori-medium`**: British, female. The mirror and sherpa files are Bryce Beattie's version, whose card says public domain. The official repository now holds a different cori under CC BY 4.0. `en_GB-cori-high` is the same reader at 114 MB.
- The kristin, john, norman, ljspeech, bryce and mirror cori configs use the espeak voice `en`, which [espeak-ng defines as English (Great Britain)](https://github.com/espeak-ng/espeak-ng/blob/master/espeak-ng-data/lang/gmw/en). The American ones were trained that way, so listen for British-sounding words before choosing.
- **"See URL" cards.** Jenny's [dataset page](https://github.com/dioco-group/jenny-tts-dataset) permits commercial use but requires the voice to be called "Jenny". The Mycroft sources behind amy, danny and kusal were not followed up.

## Licences

The licence above covers the **dataset**. Many models were fine-tuned from another voice first:

- Mirror `fr_FR-siwis-medium`: "Finetuned from U.S. English lessac voice (medium quality)" ([card](https://huggingface.co/diffusionstudio/piper-voices/blob/main/fr/fr_FR/siwis/medium/MODEL_CARD)). The sherpa copy's [card](https://huggingface.co/csukuangfj/vits-piper-fr_FR-siwis-medium/blob/main/MODEL_CARD) says the same.
- The mirror's `de_DE-thorsten-medium`, which the web app uses now, has the same base ([card](https://huggingface.co/diffusionstudio/piper-voices/blob/main/de/de_DE/thorsten/medium/MODEL_CARD)). So this is not new to French.
- The [Lessac data licence](https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html) allows research purposes and excludes commercial use, naming the development of voice synthesis products.
- The low voices gilles and siwis were fine-tuned from Ryan, whose card says CC BY-NC-SA 4.0.

Whether those terms reach a model fine-tuned from such a voice is a legal question this research cannot answer. Both repositories label themselves MIT as a whole. If the app must avoid the question, the choices are kristin, john, norman, ljspeech or cori for English, and `fr_FR-mls-medium` for French. The retrained official siwis avoids it too (base: `hifi_tts_92`, CC BY 4.0), but needs a newer web engine and a new Android conversion.

## Can the web app load them?

**Yes in principle, for every id with a mirror size above.**

- The library lists all of them, and takes the espeak voice, sample rate and noise settings from each voice's own config.
- The bundled phonemizer data already has the French and English dictionaries, and the `en-US` and `en-GB-x-rp` voices ([`@diffusionstudio/piper-wasm` 1.0.0](https://www.npmjs.com/package/@diffusionstudio/piper-wasm)). The 33 MB runtime is shared, so a second language costs only its model.
- I compared 25 mirror configs, covering all seven French voices and the main English ones, with Thorsten's. Every shared phoneme has the same id. The `low` voices from Piper 0.2.0 (such as gilles and siwis low) know only 130 symbols against Thorsten's 152, so an unusual symbol could make a clip fail; the browser voice would then speak.

What has to change:

| Where | Now | Needed |
|---|---|---|
| `src/lib/thorsten.ts:7-9`, `:81-124` | One voice id, one size, one "downloaded" flag | A voice per Learning language, with its own size and flag |
| `src/lib/thorsten.worker.ts:17-34` | `session ??=` keeps the first model and ignores later voice ids | Drop the session when the id changes, **and** set `TtsSession._instance = null` as `remove` does (`:47-48`). The library otherwise hands back the old model under the new name |
| `src/data/voice.ts:39`, `:52`, `:57`, `:66-83` | `engine === 'thorsten'` and `THORSTEN_VOICE` | Choose the voice by Learning language |
| `packages/core/src/types.ts:526` | `VoiceEngine = 'browser' \| 'thorsten'` | A name that fits any offline voice, and a migration for the saved value |
| `src/features/settings/VoiceField.tsx`, `src/app/layout/VoiceSelect.tsx` | Offer Thorsten whatever the language | Offer that language's voice |
| `VoiceField.tsx:75` | Removing the voice clears all clips | Clear only that voice's clips |

The saved clip key already contains the voice id (`src/data/clips.ts:7-9`), so clips of different voices cannot mix. They do share one 100 MB limit.

## Can the Android app load them?

**Yes in principle, for every id with a sherpa archive above.** They come from the same release with the same naming, and `modelType: 'vits'`, `tokens.txt` and `espeak-ng-data` are used the same way. A raw Piper file does not work: sherpa-onnx [needs metadata added to the model](https://k2-fsa.github.io/sherpa/onnx/tts/piper.html).

What has to change in `mobile/src/voice/thorsten.ts`:

| Lines | Now | Needed |
|---|---|---|
| `13-16`, `22-25` | Fixed model name, URL and size | One entry per language |
| `33-57` | One status | One status per voice |
| `77-93` | One engine, no voice check | Unload and load again when the voice changes |
| `117-120` | The clip's file name is a hash of speed and text only | **Add the voice id.** Otherwise a word spelled the same in two languages ("Restaurant") plays the other language's clip |
| `220` | Checks the model by saying "Hallo" | A word in that language |
| `242-250` | Removing the voice deletes all clips | Only that voice's clips |

`mobile/src/speech.ts:48-53` and the Settings texts (`mobile/src/settings/groups.tsx:306`, `:331`) are German-only too.

**Upgrade warning.** `react-native-sherpa-onnx` 0.4.4 pins sherpa-onnx 1.12.35 for Android. Version 2.0.0 of sherpa-onnx lists ["Remove espeak-ng and piper-phonemize"](https://github.com/k2-fsa/sherpa-onnx/blob/master/CHANGELOG.md), which these archives rely on. Check it before moving to a wrapper built on 2.x; it affects Thorsten as well.

## Browser voices (web)

`voicesFor(lang)` already works for any language (`src/lib/speech.ts:13-20`), and Settings passes it the language's tag. Only `browserSpeak` is fixed to `de-DE` (`src/lib/speech.ts:33`). Give it the Learning language's tag. A saved voice from another language is not found in the filtered list, so it falls back to a right one (`:37`), but the choice is not remembered per language.

What a user gets depends on the device ([MDN, getVoices](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis/getVoices)):

- **Chrome's Google voices** include `fr-FR`, `en-US` and two `en-GB` voices, and no Arabic ([Chromium manifest](https://chromium.googlesource.com/chromium/src/+/main/chrome/browser/resources/network_speech_synthesis/mv3/manifest.json)).
- **Windows** lists Paul, Hortence and Julie for French (France), David, Mark and Zira for American English, and George, Hazel and Susan for British English. The language's voice has to be installed ([Microsoft](https://support.microsoft.com/en-us/windows/appendix-a-supported-languages-and-voices-4486e345-7730-53da-fcfe-55cc64300f01)).
- Some voices are remote and need internet ([MDN, localService](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)).

## Phone voices (Android)

The voices come from the phone's speech engine, and users can install voice data per language ([Google](https://support.google.com/accessibility/android/answer/6006983?hl=en)).

**`language: 'de-DE'` has no effect on Android with `expo-speech` 58.0.4, and `'fr-FR'` would not either.** By the source:

1. The native module calls `Locale.Builder().setLanguage(it)` with the whole tag, and on `IllformedLocaleException` uses `Locale.getDefault()` ([SpeechModule.kt](https://github.com/expo/expo/blob/main/packages/expo-speech/android/src/main/java/expo/modules/speech/SpeechModule.kt); the published 58.0.4 package has the same code).
2. Android accepts only 2 to 8 letters there, so the hyphen makes it throw ([LanguageTag.java](https://android.googlesource.com/platform/libcore/+/refs/heads/main/ojluni/src/main/java/sun/util/locale/LanguageTag.java), `isLanguage`).

So with "Phone default", text is spoken in the **phone's own language**. This would affect German today (`mobile/src/speech.ts:53`) on a phone not set to German. A test expects `de-DE` (`mobile/test/voice.test.ts`), but against a mock. Two ways around it: pass the bare code (`'de'`, `'fr'`, `'en'`), or always pass a voice id of the right language. The bare code cannot ask for American or British English.

Two more changes are needed. The Settings list keeps only voices starting with `de` (`mobile/src/settings/groups.tsx:306`). And the saved voice must be per language: Android applies the voice id after the language, so a saved German voice would read French text.

## Settings that must become per language

`voiceEngine` and `voiceURI` are single values per device and do not sync (`packages/core/src/sync.ts:61-68`). With a language switch, each needs one value per Learning language. `speechRate` can stay shared.

## Is an Arabic voice needed?

**No.** All callers of `speak`, `prepareSpeech` and `useSay` on both apps pass Learning-language text: the card's main answer (`germanText`, `packages/core/src/german.ts:55-60`), its example, story paragraphs and words, questions and answers, grammar sentences, saved Sentences and the test phrase. None passes a translation or meaning.

If spoken meanings are ever wanted, Piper has `ar_JO-kareem` (low and medium). Its licence is "See URL", and it was not studied here.

## Not verified

- **How any voice sounds.** Tiers are Piper's labels. Short words matter most for flashcards, so listen first: [Piper samples](https://rhasspy.github.io/piper-samples), which may already play the retrained versions.
- **That the models load and speak.** This is from configs, file lists and code. No voice was run in the browser or on a phone, and speed was not measured.
- **The `expo-speech` language fault on a device.** It is read from source only. A quick test: a phone set to English, "Phone default", a German card.
- **Whether a base model's licence applies to fine-tuned models.**
- **The exact voices in Safari, Firefox, Edge and on particular phones.**
- **How much memory is freed when the web app swaps models.** The library has no release call in the code read.
