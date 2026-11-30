/*
 * Native modules the app imports that jest-expo does not mock itself. Tests that drive the network
 * pass their own source to the sync triggers instead.
 */
jest.mock('@react-native-community/netinfo', () => jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'))

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(async () => 'id'),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  AndroidImportance: { HIGH: 4, DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: 'date', DAILY: 'daily' },
}))
jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn(), getAvailableVoicesAsync: jest.fn(async () => []), isSpeakingAsync: jest.fn(async () => false) }))
jest.mock('expo-image-picker', () => ({ launchCameraAsync: jest.fn(), launchImageLibraryAsync: jest.fn(), requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })) }))
jest.mock('expo-image-manipulator', () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: 'jpeg' } }))
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }))
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(), isAvailableAsync: jest.fn(async () => true) }))

// Gesture handler binds its gestures to the worklets UI runtime, which Jest does not have.
jest.mock('react-native-worklets', () => ({ ...jest.requireActual('react-native-worklets'), getUIRuntimeHolder: () => ({}) }))

// The Thorsten voice: sherpa-onnx and the audio player are native. Tests that speak with Thorsten set
// their own behaviour on these mocks.
jest.mock('react-native-sherpa-onnx', () => ({ fileModelPath: (path: string) => ({ type: 'file', path }) }))
jest.mock('react-native-sherpa-onnx/tts', () => ({ createTTS: jest.fn(), saveAudioToFile: jest.fn(async () => '') }))
jest.mock('react-native-sherpa-onnx/extraction', () => ({ extractArchive: jest.fn() }))
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(() => ({ play: jest.fn(), pause: jest.fn(), remove: jest.fn(), addListener: jest.fn() })) }))
