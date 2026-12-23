/*
 * Settings → Audio on Android (docs/android-voice.md): one voice per Learning language from the
 * phone's own, the old German choice kept as German's, and a language the phone cannot read says so.
 */
import { render } from '@testing-library/react-native'
import { fireEvent, screen, waitFor } from 'expo-router/testing-library'
import * as Speech from 'expo-speech'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { readSettings } from '../src/data/settings'
import { AudioGroup } from '../src/settings/groups'
import { phoneVoices } from '../src/speech'
import { createLocalLibrary } from '../src/store/library'
import { LocalLibraryProvider } from '../src/store/live'
import { nodeSqliteAdapter } from './store/nodeSqlite'

const voice = (identifier: string, language: string) => ({ identifier, name: identifier, language, quality: 'Default' })
const voices = Speech.getAvailableVoicesAsync as jest.Mock
let before: (() => Promise<unknown>) | undefined

beforeEach(() => {
  before = voices.getMockImplementation()
  voices.mockResolvedValue([voice('de-de-x-nfh-local', 'de-DE'), voice('de-de-x-deb-local', 'de-DE'), voice('en-gb-x-gba-local', 'en-GB'), voice('en-us-x-sfg-local', 'en-US')])
})

afterEach(async () => {
  voices.mockImplementation(before)
  await phoneVoices(true)
})

async function openAudio(device?: object) {
  const library = createLocalLibrary(nodeSqliteAdapter())
  if (device) library.put('kv', { key: 'deviceSettings', value: device })
  // The voice picker opens in a sheet, which keeps clear of the system bars.
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 400, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LocalLibraryProvider library={library}>
        <AudioGroup />
      </LocalLibraryProvider>
    </SafeAreaProvider>,
  )
  return library
}

describe('Settings → Audio', () => {
  it('shows a voice for each Learning language, the old German choice as German', async () => {
    await openAudio({ voiceURI: 'de-de-x-deb-local' })
    expect(await screen.findByRole('button', { name: 'German voice: de-de-x-deb-local' })).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'French voice: None on this phone' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'English voice: Automatic' })).toBeTruthy()
  })

  it('saves the voice of one language without touching the others', async () => {
    const library = await openAudio({ voices: { de: 'de-de-x-deb-local' } })
    await fireEvent.press(await screen.findByRole('button', { name: 'English voice: Automatic' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'en-gb-x-gba-local' }))
    await waitFor(() => expect(readSettings(library).voices).toEqual({ de: 'de-de-x-deb-local', en: 'en-gb-x-gba-local' }))
  })
})
