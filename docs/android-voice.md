# Thorsten voice on Android

The Android app's offline German voice. It is the same Piper voice as the web's ([voice.md](voice.md)), `de_DE-thorsten-medium`, run natively by [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) through [react-native-sherpa-onnx](https://github.com/XDcobra/react-native-sherpa-onnx). No server, key or account. The phone's own voice (expo-speech) stays as the default and as the fallback.

## Where things live

| Part | File | Job |
|---|---|---|
| Speaking | [mobile/src/speech.ts](../mobile/src/speech.ts) | `speak`, `stopSpeaking`, `prepareSpeech`, `useSay`, `sayOptions`. Picks Thorsten or the phone voice and plays clips with expo-audio |
| Voice | [mobile/src/voice/thorsten.ts](../mobile/src/voice/thorsten.ts) | Download, unpack, check, remove; the sherpa-onnx engine; saved clips |
| Settings | [mobile/src/settings/groups.tsx](../mobile/src/settings/groups.tsx) | *German voice*: Thorsten or a phone voice. Download progress and cancel, remove |
| Build | [mobile/plugins/withSherpaOnnx.js](../mobile/plugins/withSherpaOnnx.js) | Leaves sherpa-onnx's FFmpeg out of the APK |

The setting is the web's `voiceEngine` (`'browser'` means the phone voice here), a device setting that does not sync.

## How it works

1. **Download.** Picking *Thorsten* under Settings → Audio → German voice asks first, then downloads `vits-piper-de_DE-thorsten-medium.tar.bz2` (67 MB) from the sherpa-onnx `tts-models` release into the cache directory. sherpa-onnx unpacks it to `<documents>/voices/` (model, `tokens.txt`, `espeak-ng-data`) and the archive is deleted.
2. **Check.** The model is loaded and says *Hallo* once. Only then is `voices/<model>.ready` written and the voice turned on. A failed or cancelled download deletes everything it wrote.
3. **Speaking.** `speak` looks for a saved clip of the text at this speed (`<cache>/voice-clips/<hash>.wav`). If there is none, the engine makes one and saves it. The speed goes to sherpa-onnx, which speaks slower or faster at the same pitch, so each speed has its own clip. Every `speak` or `stopSpeaking` bumps a counter, so a clip that is made late never plays over newer audio.
4. **Ahead of time.** Practice makes the card's clip while the card is on screen. The story reader makes the next paragraph while the current one plays. Screens using `useSay` load the model when they open.
5. **Fallback.** Until the voice is downloaded, or if making a clip fails, the phone voice speaks.

Clips are kept under 80 MB (oldest dropped first, checked once a session). Android may also clear the cache directory; clips are made again when needed. Removing the voice deletes the model and the clips and switches back to the phone voice.

## Limits

- **First clip of a session** waits for the model to load, unless the screen warmed it up.
- **One clip at a time.** The engine is one native instance; requests queue.
- **Pronunciation** is the web's: rare words can come out wrong. The phone voice is one switch away.
- **Not measured on a phone yet.** Load time and clip times are still to be measured on a real device.

## Credits

Voice by Thorsten Müller, [Thorsten-Voice](https://github.com/thorstenMueller/Thorsten-Voice) (CC0). Engine: [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) (Apache 2.0) with [react-native-sherpa-onnx](https://github.com/XDcobra/react-native-sherpa-onnx) (MIT).
