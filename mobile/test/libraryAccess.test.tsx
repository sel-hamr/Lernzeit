/*
 * The Android screens follow the signed-in User's role: a Normal user reaches no control that adds,
 * edits, deletes, moves or imports Library items, and still practises, answers, reads, times and
 * plans; an Admin sees everything.
 */
import type { TopicGoal } from '@lernzeit/core/types'
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import type { Role } from '@lernzeit/core/roles'
import { createAccountService } from '../src/account'
import { createDeck, quickAddCard } from '../src/cards/data'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

/** A phone signed in as `role`, with a deck holding one card. */
function signedInAs(role: Role): { library: LocalLibrary; cardId: string } {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role })
  library.put('kv', { key: 'starterOffer', value: 'done' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  const deck = createDeck(library, { name: 'Tiere' })
  const card = quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
  return { library, cardId: card.id }
}

const button = (name: string | RegExp) => screen.queryByRole('button', { name })

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('Flashcards', () => {
  const EDITS = ['Quick add a card', 'New card', 'New deck', 'Import cards from a CSV']

  it('offers a Normal user practice and history, but no adding, editing or importing', async () => {
    const { cardId } = signedInAs('normal')
    await renderRouter(routes, { initialUrl: '/flashcards' })
    expect(await screen.findByRole('button', { name: 'Practise all decks' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'More' }))
    expect(await screen.findByRole('button', { name: 'Practice days' })).toBeTruthy()
    expect(button('Practice history')).toBeTruthy()
    for (const edit of EDITS) expect(button(edit)).toBeNull()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: `/card/${cardId}` })
    expect(await screen.findByText('der Hund')).toBeTruthy()
    expect(button('Edit')).toBeNull()
  })

  it('offers an Admin every way to add and edit', async () => {
    const { cardId } = signedInAs('admin')
    await renderRouter(routes, { initialUrl: '/flashcards' })
    await fireEvent.press(await screen.findByRole('button', { name: 'More' }))
    for (const edit of EDITS) expect(await screen.findByRole('button', { name: edit })).toBeTruthy()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: `/card/${cardId}` })
    expect(await screen.findByRole('button', { name: 'Edit' })).toBeTruthy()
  })
})

describe('the editors', () => {
  const EDITORS = ['/card/edit', '/import-csv', '/story/edit', '/grammar/edit', '/doc/edit']

  it('cannot be opened by a Normal user, even by their address: it leads to Today', async () => {
    signedInAs('normal')
    for (const url of EDITORS) {
      await renderRouter(routes, { initialUrl: url })
      await waitFor(() => expect(screen).toHavePathname('/'))
      await screen.unmount()
    }
  })

  it('open for an Admin', async () => {
    signedInAs('admin')
    for (const url of EDITORS) {
      await renderRouter(routes, { initialUrl: url })
      expect(screen).toHavePathname(url)
      await screen.unmount()
    }
  })
})

describe('Practice', () => {
  it('lets a Normal user practise a card, with no way to edit it', async () => {
    const { cardId } = signedInAs('normal')
    await renderRouter(routes, { initialUrl: `/practice?card=${cardId}` })
    expect(await screen.findByRole('button', { name: 'Show answer' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'More' }))
    expect(await screen.findByText('Speaking speed')).toBeTruthy()
    expect(button('Edit card')).toBeNull()
  })

  it('lets an Admin edit the card from the round', async () => {
    const { cardId } = signedInAs('admin')
    await renderRouter(routes, { initialUrl: `/practice?card=${cardId}` })
    await fireEvent.press(await screen.findByRole('button', { name: 'More' }))
    expect(await screen.findByRole('button', { name: 'Edit card' })).toBeTruthy()
  })
})

describe('Stories', () => {
  const story = { id: 's1', title: 'Im Park', text: 'Die Katze spielt im Park.', tags: [], createdAt: 1, updatedAt: 1 }
  const WRITES = ['Write with AI', 'New story']

  it('lets a Normal user read and look words up, but not write, edit or add cards', async () => {
    const { library } = signedInAs('normal')
    library.put('stories', story)
    await renderRouter(routes, { initialUrl: '/stories' })
    expect(await screen.findByText('Im Park')).toBeTruthy()
    for (const write of WRITES) expect(button(write)).toBeNull()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/story/s1' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Reader options' }))
    expect(await screen.findByText('Highlights')).toBeTruthy()
    expect(button('Edit story')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Katze' }))
    expect(await screen.findByRole('button', { name: 'Look it up on LEO' })).toBeTruthy()
    expect(button('Add card')).toBeNull()
  })

  it('offers no starter stories or writing to a Normal user with none yet', async () => {
    signedInAs('normal')
    await renderRouter(routes, { initialUrl: '/stories' })
    expect(await screen.findByText('No stories yet')).toBeTruthy()
    for (const write of [...WRITES, 'Add starter stories', 'Write a story']) expect(button(write)).toBeNull()
  })

  it('lets an Admin write, edit and add words', async () => {
    const { library } = signedInAs('admin')
    library.put('stories', story)
    await renderRouter(routes, { initialUrl: '/stories' })
    for (const write of WRITES) expect(await screen.findByRole('button', { name: write })).toBeTruthy()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/story/s1' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Reader options' }))
    expect(await screen.findByRole('button', { name: 'Edit story' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Katze' }))
    expect(await screen.findByRole('button', { name: 'Add card' })).toBeTruthy()
  })
})

describe('Grammar', () => {
  const topic = { id: 'g1', title: 'Der Dativ', group: 'Cases', rule: 'Nach mit kommt der Dativ.', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }

  it('lets a Normal user read the topics, with no way to add or edit them', async () => {
    const { library } = signedInAs('normal')
    library.put('grammarTopics', topic)
    await renderRouter(routes, { initialUrl: '/more/grammar' })
    expect(await screen.findAllByText('Der Dativ')).not.toHaveLength(0)
    expect(button('New topic')).toBeNull()
    expect(button('More')).toBeNull()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/grammar/g1' })
    expect(await screen.findByRole('button', { name: 'Practise' })).toBeTruthy()
    expect(button('Edit topic')).toBeNull()
  })

  it('offers no starter topics or writing to a Normal user with none yet', async () => {
    signedInAs('normal')
    await renderRouter(routes, { initialUrl: '/more/grammar' })
    expect(await screen.findByText('No grammar topics yet')).toBeTruthy()
    expect(button('Add starter topics')).toBeNull()
    expect(button('Write a topic')).toBeNull()
  })

  it('lets an Admin add and edit topics', async () => {
    const { library } = signedInAs('admin')
    library.put('grammarTopics', topic)
    await renderRouter(routes, { initialUrl: '/more/grammar' })
    expect(await screen.findByRole('button', { name: 'New topic' })).toBeTruthy()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/grammar/g1' })
    expect(await screen.findByRole('button', { name: 'Edit topic' })).toBeTruthy()
  })
})

describe('Questions', () => {
  const question = { id: 'q1', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 }

  it('lets a Normal user practise and write their own answer, with no way to add or edit questions', async () => {
    const { library } = signedInAs('normal')
    library.put('questions', question)
    await renderRouter(routes, { initialUrl: '/more/questions' })
    expect(await screen.findByRole('button', { name: 'Practise all' })).toBeTruthy()
    for (const edit of ['New question', 'More', 'Add a question to Sich vorstellen']) expect(button(edit)).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Show questions' }))
    // A question opens on their own answer only.
    await fireEvent.press(await screen.findByRole('button', { name: /Wie heißt du/ }))
    expect(await screen.findByText('Your answer')).toBeTruthy()
    expect(screen.queryByText('Question')).toBeNull()
    expect(button('Delete')).toBeNull()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/questions/practice' })
    expect(await screen.findByText('Wie heißt du?')).toBeTruthy()
    expect(button('Edit question')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Show answer' }))
    expect(await screen.findByText('None yet.')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Write your answer' }))
    await fireEvent.changeText(await screen.findByLabelText('Your answer'), 'Ich heiße Sam.')
    await fireEvent.press(screen.getByRole('button', { name: 'Save answer' }))
    // Their answer is their own Progress; the Question is as it was.
    await waitFor(() => expect(library.get('answers', 'q1')).toMatchObject({ text: 'Ich heiße Sam.' }))
    expect(library.get('questions', 'q1')).toEqual(question)
  })

  it('offers no starter questions or writing to a Normal user with none yet', async () => {
    signedInAs('normal')
    await renderRouter(routes, { initialUrl: '/more/questions' })
    expect(await screen.findByText('No questions yet')).toBeTruthy()
    expect(button('Add starter questions')).toBeNull()
    expect(button('Write a question')).toBeNull()
  })

  it('lets an Admin add and edit questions', async () => {
    const { library } = signedInAs('admin')
    library.put('questions', question)
    await renderRouter(routes, { initialUrl: '/more/questions' })
    expect(await screen.findByRole('button', { name: 'New question' })).toBeTruthy()
    expect(button('Add a question to Sich vorstellen')).toBeTruthy()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/questions/practice' })
    expect(await screen.findByRole('button', { name: 'Edit question' })).toBeTruthy()
  })
})

describe('the starter', () => {
  // The cloud Library has the starter from the start (`npm run cloud:owner`): a signed-in phone never offers it.
  const PAGES = [
    { url: '/stories', empty: 'No stories yet', offer: 'Add starter stories', write: 'Write a story', item: ['stories', { id: 's1', title: 'Im Park', text: 'Die Katze spielt im Park.', tags: [], createdAt: 1, updatedAt: 1 }], shown: 'Im Park' },
    { url: '/more/questions', empty: 'No questions yet', offer: 'Add starter questions', write: 'Write a question', item: ['questions', { id: 'q1', set: 'Sich vorstellen', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 }], shown: 'Sich vorstellen' },
    { url: '/more/grammar', empty: 'No grammar topics yet', offer: 'Add starter topics', write: 'Write a topic', item: ['grammarTopics', { id: 'g1', title: 'Der Dativ', group: 'Cases', rule: 'Nach mit kommt der Dativ.', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }], shown: 'Der Dativ' },
  ] as const

  it('is not offered to an Admin with an empty Library', async () => {
    signedInAs('admin')
    for (const page of PAGES) {
      await renderRouter(routes, { initialUrl: page.url })
      expect(await screen.findByText(page.empty)).toBeTruthy()
      expect(button(page.write)).toBeTruthy()
      expect(button(page.offer)).toBeNull()
      await screen.unmount()
    }
  })

  it('is not offered to an Admin from the pages’ menus either', async () => {
    const { library } = signedInAs('admin')
    for (const page of PAGES) {
      library.put(page.item[0], page.item[1])
      await renderRouter(routes, { initialUrl: page.url })
      expect((await screen.findAllByText(page.shown)).length).toBeGreaterThan(0)
      const more = button('More')
      if (more) await fireEvent.press(more)
      // A menu's rows show once it has slid up, so the offer is given that long to show.
      await expect(screen.findByRole('button', { name: new RegExp(`^${page.offer}`) }, { timeout: 500 })).rejects.toThrow()
      await screen.unmount()
    }
  })
})

describe('Docs', () => {
  const folder = { id: 'f1', name: 'Notizen', parentId: 'root', createdAt: 1, updatedAt: 1 }
  const doc = { id: 'doc1', folderId: 'f1', title: 'Lesetipps', body: '# Lesetipps\n\nBücher.', tags: [], createdAt: 1, updatedAt: 1 }
  const FOLDER_EDITS = ['New folder', 'Rename folder', 'Move folder', 'Delete folder']

  function withDocs(role: Role) {
    const { library } = signedInAs(role)
    library.put('docFolders', folder)
    library.put('docs', doc)
  }

  it('lets a Normal user read, pin and mark docs, with no way to add, edit, move or delete', async () => {
    withDocs('normal')
    await renderRouter(routes, { initialUrl: '/docs/f1' })
    expect(await screen.findByText('Lesetipps')).toBeTruthy()
    expect(button('New doc')).toBeNull()
    expect(button('More')).toBeNull()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/doc/doc1' })
    expect(await screen.findByRole('button', { name: 'Mark as read' })).toBeTruthy()
    expect(button('Pin')).toBeTruthy()
    expect(button('Edit')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Doc options' }))
    expect(await screen.findByRole('button', { name: 'Share the Markdown' })).toBeTruthy()
    for (const edit of ['Edit', 'Move', 'Delete']) expect(button(edit)).toBeNull()
  })

  it('lets an Admin add, edit, move and delete', async () => {
    withDocs('admin')
    await renderRouter(routes, { initialUrl: '/docs/f1' })
    expect(await screen.findByRole('button', { name: 'New doc' })).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'More' }))
    for (const edit of FOLDER_EDITS) expect(await screen.findByRole('button', { name: edit })).toBeTruthy()

    await screen.unmount()
    await renderRouter(routes, { initialUrl: '/doc/doc1' })
    await fireEvent.press(await screen.findByRole('button', { name: 'Doc options' }))
    for (const edit of ['Move', 'Delete']) expect(await screen.findByRole('button', { name: edit })).toBeTruthy()
  })
})

describe('Settings', () => {
  const goals = { mon: 60, tue: 60, wed: 60, thu: 60, fri: 60, sat: 60, sun: 60 }
  const topic = { id: 't1', name: 'Deutsch', color: 'sage', archived: false, order: 0, createdAt: 1 }

  it('lets a Normal user set their daily goals, but not add topics or change decks', async () => {
    const { library } = signedInAs('normal')
    library.put('topics', topic)
    library.put('goals', { id: 't1', goalMinutes: goals, goalHistory: [], updatedAt: 1 })
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByText('Tiere')).toBeTruthy()
    expect(button('Add a topic')).toBeNull()
    expect(button('Edit deck Tiere')).toBeNull()

    await fireEvent.press(screen.getByRole('button', { name: 'Daily goal for Deutsch' }))
    await fireEvent.press(await screen.findByRole('button', { name: 'More Monday' }))
    expect(screen.queryByText('Name')).toBeNull()
    expect(screen.queryByText('Archived')).toBeNull()
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }))
    // Their Goal is their own Progress; the Topic is as it was.
    await waitFor(() => expect(library.get<TopicGoal>('goals', 't1')?.goalMinutes.mon).toBe(75))
    expect(library.get('topics', 't1')).toEqual(topic)
  })

  it('lets an Admin add topics and change decks', async () => {
    const { library } = signedInAs('admin')
    library.put('topics', topic)
    await renderRouter(routes, { initialUrl: '/settings' })
    expect(await screen.findByRole('button', { name: 'Add a topic' })).toBeTruthy()
    expect(button('Edit deck Tiere')).toBeTruthy()
    await fireEvent.press(screen.getByRole('button', { name: 'Edit Deutsch' }))
    expect(await screen.findByText('Name')).toBeTruthy()
  })
})
