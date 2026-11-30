/*
 * Gradle properties for react-native-sherpa-onnx (the offline Thorsten voice, src/voice/thorsten.ts).
 * The app only makes speech and unpacks the voice's .tar.bz2, so FFmpeg (audio conversion) is left
 * out of the APK; libarchive stays for the unpacking.
 */
const { withGradleProperties } = require('expo/config-plugins')

const PROPERTIES = { sherpaOnnxDisableFfmpeg: 'true' }

module.exports = function withSherpaOnnx(config) {
  return withGradleProperties(config, (cfg) => {
    for (const [key, value] of Object.entries(PROPERTIES)) {
      cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key === key))
      cfg.modResults.push({ type: 'property', key, value })
    }
    return cfg
  })
}
