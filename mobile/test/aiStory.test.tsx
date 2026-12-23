import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Linking, Share } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import type { LanguageCode } from '@lernzeit/core/languages'
import { claudeUrl, type Connector } from '../src/claude/connection'
import { KeepLanguage } from '../src/data/learningLanguage'
import { AiStorySheet, WAIT_SYNC_EVERY } from '../src/stories/AiStorySheet'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { LocalLibraryProvider } from '../src/store/live'
import { SyncEngineProvider } from '../src/sync/engineContext'
import type { SyncEngine } from '../src/sync/engine'
import { nodeSqliteAdapter } from './store/nodeSqlite'

const connector = (apps: { id: string; clientName: string; createdAt: number }[]): Connector => ({
  connectedApps: jest.fn(async () => apps),
  mcpInfo: jest.fn(async () => ({ url: 'https://cloud.test/mcp' })),
})
const CLAUDE = [{ id: 'g1', clientName: 'Claude', createdAt: 1 }]

function setup() {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.put('decks', { id: 'food', name: 'Food', createdAt: 1 })
  for (const [i, german] of ['Hund', 'Katze', 'Brot', 'gehen'].entries())
    library.put('cards', { id: `c${i}`, deckId: 'food', type: 'word', english: german, german, tags: [], createdAt: i, updatedAt: i })
  return library
}

async function open(library: LocalLibrary, apps = CLAUDE, engine?: Pick<SyncEngine, 'syncNow'>, language: LanguageCode = 'de') {
  const onRead = jest.fn()
  const c = connector(apps)
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <LocalLibraryProvider library={library}>
        <SyncEngineProvider engine={engine as SyncEngine | undefined}>
          <KeepLanguage language={language}>
            <AiStorySheet open onClose={() => {}} onRead={onRead} connector={c} />
          </KeepLanguage>
        </SyncEngineProvider>
      </LocalLibraryProvider>
    </SafeAreaProvider>,
  )
  await act(async () => {})
  return { onRead, connector: c }
}

afterEach(() => {
  jest.restoreAllMocks()
  jest.useRealTimers()
})

describe('Write a story with AI', () => {
  it('says Claude is connected and shows the practice words', async () => {
    await open(setup())
    expect(screen.getByTestId('ai-story-connected')).toBeTruthy()
    expect(screen.getByTestId('ai-story-practice').props.children).toBe('Hund, Katze, Brot, gehen')
  })

  it('uses every word of the decks you pick, from all of them', async () => {
    const library = setup()
    library.put('decks', { id: 'travel', name: 'Travel', createdAt: 2 })
    for (const [i, german] of ['fahren', 'laufen', 'bringen'].entries())
      library.put('cards', { id: `t${i}`, deckId: 'travel', type: 'word', english: german, german, tags: [], createdAt: 10 + i, updatedAt: 10 + i })
    await open(library)
    await fireEvent.press(screen.getByTestId('ai-story-decks'))
    await fireEvent.press(screen.getByText('Food · 4'))
    await fireEvent.press(screen.getByText('Travel · 3'))
    expect(screen.getByText('Your words · Claude uses all 7')).toBeTruthy()
    expect(screen.getByTestId('ai-story-practice').props.children).toBe('Hund, fahren, Katze, laufen, Brot, bringen, gehen')
    expect(screen.queryByTestId('ai-story-shuffle')).toBeNull()
    await fireEvent.press(screen.getByTestId('ai-story-see-prompt'))
    expect(String(screen.getByTestId('ai-story-prompt').props.children)).toContain('- The words of my decks, 7 in all: Hund, fahren')
  })

  it('shows how to connect Claude, with the address, when it is not connected', async () => {
    await open(setup(), [])
    expect(screen.getByText('Connect Claude first')).toBeTruthy()
    expect(screen.getByTestId('ai-story-connect-url').props.children).toBe('https://cloud.test/mcp')
  })

  it('remembers the level and length for next time', async () => {
    const library = setup()
    await open(library)
    await fireEvent.press(screen.getByText('B1'))
    await fireEvent.press(screen.getByText('Long · 350'))
    expect(library.getMeta('aiStoryChoices:de')).toEqual({ level: 'B1', length: 'long' })
  })

  it('starts German with the level, length and decks saved before there was one choice per language', async () => {
    const library = setup()
    library.setMeta('aiStoryChoices', { level: 'B1', length: 'long' })
    library.setMeta('aiStoryDecks', ['food'])
    await open(library)
    expect(screen.getByText('Long · 350')).toBeTruthy()
    expect(screen.getByText('Your words · Claude uses all 4')).toBeTruthy()
  })

  it('remembers the level and length of another language apart from German’s', async () => {
    const library = setup()
    library.setMeta('aiStoryChoices', { level: 'B1', length: 'long' })
    library.setMeta('aiStoryDecks', ['food'])
    library.put('decks', { id: 'animaux', name: 'Animaux', language: 'fr', createdAt: 3 })
    library.put('cards', { id: 'f1', deckId: 'animaux', type: 'word', english: 'dog', german: 'chien', tags: [], createdAt: 20, updatedAt: 20 })
    await open(library, CLAUDE, undefined, 'fr')
    expect(screen.getByText('Short · 80')).toBeTruthy()
    await fireEvent.press(screen.getByText('A2'))
    expect(library.getMeta('aiStoryChoices:fr')).toEqual({ level: 'A2', length: 'short' })
    expect(library.getMeta('aiStoryChoices')).toEqual({ level: 'B1', length: 'long' })
    await fireEvent.press(screen.getByTestId('ai-story-see-prompt'))
    expect(String(screen.getByTestId('ai-story-prompt').props.children)).toContain('I am learning French at level A2')
  })

  it('offers the theme ideas of the language', async () => {
    await open(setup(), CLAUDE, undefined, 'en')
    expect(screen.getByText('A trip to New York')).toBeTruthy()
    expect(screen.queryByText('A trip to Berlin')).toBeNull()
    await fireEvent.press(screen.getByText('Fairy tales & legends'))
    expect(screen.getByText('Robin Hood')).toBeTruthy()
    expect(screen.queryByText('Hansel and Gretel')).toBeNull()
  })

  it('shows the prompt on request', async () => {
    await open(setup())
    await fireEvent.press(screen.getByTestId('ai-story-see-prompt'))
    expect(String(screen.getByTestId('ai-story-prompt').props.children)).toContain('I am learning German at level A1')
  })

  it('opens claude.ai with the prompt', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    await open(setup())
    await fireEvent.press(screen.getByTestId('ai-story-open'))
    expect(openURL.mock.calls[0][0]).toMatch(/^https:\/\/claude\.ai\/new\?q=I%20am%20learning%20German/)
    expect(claudeUrl('a b')).toBe('https://claude.ai/new?q=a%20b')
  })

  it('checks the cloud every few seconds after sharing, and offers the story once it is here', async () => {
    jest.useFakeTimers()
    jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction, activityType: undefined })
    const syncNow = jest.fn(async () => ({}) as never)
    const library = setup()
    const { onRead } = await open(library, CLAUDE, { syncNow })
    await fireEvent.press(screen.getByTestId('ai-story-share'))
    expect(screen.getByTestId('ai-story-progress')).toBeTruthy()
    await act(async () => {
      jest.advanceTimersByTime(WAIT_SYNC_EVERY * 2)
    })
    expect(syncNow).toHaveBeenCalledTimes(2)

    await act(async () => {
      library.put('stories', { id: 's1', title: 'Der Hund', text: 'Der Hund läuft.', tags: ['ai'], createdAt: Date.now() + 1, updatedAt: Date.now() + 1 })
    })
    await fireEvent.press(screen.getByTestId('ai-story-read'))
    expect(onRead).toHaveBeenCalledWith('s1')
  })

  it('shows the ideas of a genre, and a surprise idea under its genre', async () => {
    jest.spyOn(Math, 'random').mockReturnValue(0)
    await open(setup())
    await fireEvent.press(screen.getByText('Horror'))
    await fireEvent.press(screen.getByText('The haunted flat'))
    expect(screen.getByDisplayValue(/footsteps in the empty room/)).toBeTruthy()
    await fireEvent.press(screen.getByTestId('ai-story-surprise'))
    expect(screen.getByDisplayValue(/Rotkäppchen takes cake/)).toBeTruthy()
    expect(screen.getByText('Hansel and Gretel')).toBeTruthy()
  })
})
