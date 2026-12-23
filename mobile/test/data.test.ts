import type { Card, Sentence, SentenceStudy } from '@lernzeit/core/types'
import { uniformGoals } from '@lernzeit/core/goals'
import { createPrivateTopic, createTopic, readTopics } from '../src/data/topics'
import { startTimer, stopTimer } from '../src/timer/timerStore'
import { readDoc, setDocPinned } from '../src/docs/data'
import { readQuestions, saveMyAnswer } from '../src/questions/data'
import { markStoryRead, readStory } from '../src/stories/data'
import { OfflineError, type Api } from '../src/api'
import { quickAddCard, createDeck } from '../src/cards/data'
import { exportBackup, fromBase64, resetAllData, restoreBackup, toBase64 } from '../src/data/backup'
import { createLocalLibrary, ACCOUNT_KEY } from '../src/store/library'
import { createMemoryFiles } from './sync/memoryFiles'
import { nodeSqliteAdapter } from './store/nodeSqlite'

const api = (at = 5_000): Api => ({ reset: jest.fn(async () => ({ at })) }) as unknown as Api

function signedIn() {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta(ACCOUNT_KEY, { email: 'a@b.c' })
  return library
}

describe('base64', () => {
  it('round-trips bytes of any length', () => {
    for (const bytes of [[], [1], [1, 2], [1, 2, 3], [250, 251, 252, 253]]) expect([...fromBase64(toBase64(new Uint8Array(bytes)))]).toEqual(bytes)
    expect(toBase64(new TextEncoder().encode('Lernzeit'))).toBe('TGVybnplaXQ=')
  })
})

describe('backup, restore and reset', () => {
  it('exports pictures as data URLs and restores the whole library after emptying the cloud', async () => {
    const files = createMemoryFiles()
    const library = signedIn()
    const deck = createDeck(library, { name: 'Words', language: 'de' })
    const card = quickAddCard(library, { english: 'dog', german: 'der Hund', deckId: deck.id })
    const path = files.pathFor('pic')
    await files.write(path, new Uint8Array([9, 8, 7]))
    library.putImageFile({ id: 'pic', path, type: 'image/jpeg', width: 10, height: 10, fit: 'cover' })
    library.put('images', { id: 'pic', width: 10, height: 10, fit: 'cover', type: 'image/jpeg' })
    library.put('cards', { ...library.get<Card>('cards', card.id)!, imageId: 'pic' })

    const backup = await exportBackup(library, files)
    expect(backup).toMatchObject({ app: 'lernzeit', version: 2, learningLanguage: 'de' })
    expect(backup.images[0].dataUrl).toBe('data:image/jpeg;base64,CQgH')
    expect(backup.cards).toHaveLength(1)

    const cloud = api()
    const other = signedIn()
    other.put('topics', { id: 't', name: 'Old' })
    const result = await restoreBackup(other, cloud, files, JSON.parse(JSON.stringify(backup)))
    expect(cloud.reset).toHaveBeenCalledTimes(1)
    expect(result.cards).toBe(1)
    expect(other.get('topics', 't')).toBeUndefined()
    expect(other.get<Card>('cards', card.id)?.german).toBe('Hund')
    expect(other.imageFile('pic')?.type).toBe('image/jpeg')
    expect([...(await files.read(files.pathFor('pic')))]).toEqual([9, 8, 7])
    // Everything restored waits to go up, stamped after the cloud's reset.
    const outbox = other.outbox()
    expect(outbox.length).toBeGreaterThan(3)
    expect(outbox.every((o) => o.at > 5_000)).toBe(true)
    expect(outbox.some((o) => o.tbl === 'kv' && o.id === 'seeded')).toBe(true)
  })

  it('keeps the User’s answers, reading and Goals on the records, as backups always had them, and restores them as their own', async () => {
    const files = createMemoryFiles()
    const library = signedIn()
    const topic = createTopic(library, { name: 'Deutsch', color: 'sage', goals: uniformGoals(25) }, '2026-12-01')
    library.put('questions', { id: 'q1', set: 'Ich', question: 'Wie heißt du?', tags: [], createdAt: 1, updatedAt: 1 })
    library.put('stories', { id: 's1', title: 'Im Park', text: 'Die Katze spielt.', tags: [], createdAt: 1, updatedAt: 1 })
    library.put('docs', { id: 'd1', folderId: 'root', title: 'Tipps', body: 'Lies.', tags: [], createdAt: 1, updatedAt: 1 })
    saveMyAnswer(library, 'q1', 'Ich heiße Sam.')
    markStoryRead(library, 's1')
    setDocPinned(library, 'd1', true)

    const backup = await exportBackup(library, files)
    expect(backup.questions).toMatchObject([{ id: 'q1', myAnswer: 'Ich heiße Sam.' }])
    expect(backup.stories).toMatchObject([{ id: 's1', readCount: 1 }])
    expect(backup.docs).toMatchObject([{ id: 'd1', pinned: true }])
    expect(backup.topics).toMatchObject([{ id: topic.id, goalMinutes: uniformGoals(25) }])

    const other = signedIn()
    await restoreBackup(other, api(), files, JSON.parse(JSON.stringify(backup)))
    expect(readQuestions(other)).toMatchObject([{ id: 'q1', myAnswer: 'Ich heiße Sam.' }])
    expect(readStory(other, 's1')?.readCount).toBe(1)
    expect(readDoc(other, 'd1')?.pinned).toBe(true)
    expect(readTopics(other)).toMatchObject([{ id: topic.id, goalMinutes: uniformGoals(25) }])
    // The Library records hold none of it.
    expect(other.get('questions', 'q1')).not.toHaveProperty('myAnswer')
    expect(other.get('topics', topic.id)).not.toHaveProperty('goalMinutes')
  })

  it('keeps the User’s Private topics with their Goals, and restores them with the Study sessions on them', async () => {
    const files = createMemoryFiles()
    const library = signedIn()
    const gym = createPrivateTopic(library, { name: 'Gym', color: 'teal', goals: uniformGoals(40) }, '2026-12-01')
    startTimer(library, { topicId: gym.id, mode: 'free' }, 1_000_000)
    expect(stopTimer(library, 1_000_000 + 30 * 60_000)).not.toBeNull()

    const backup = await exportBackup(library, files)
    const other = signedIn()
    await restoreBackup(other, api(), files, JSON.parse(JSON.stringify(backup)))
    expect(readTopics(other)).toMatchObject([{ id: gym.id, name: 'Gym', private: true, goalMinutes: uniformGoals(40) }])
    expect(other.list('sessions', { topicId: gym.id })).toHaveLength(1)
    // A Private topic is the User's own Progress, not a Library Topic.
    expect(other.get('topics', gym.id)).toBeUndefined()
  })

  it('keeps the User’s Sentences and how often they saw each, and restores backups made before Sentences', async () => {
    const files = createMemoryFiles()
    const library = signedIn()
    const salt: Sentence = {
      id: 's1',
      german: 'Kannst du mir bitte das Salz geben?',
      translation: 'Can you pass me the salt, please?',
      grammar: [{ rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can.' }],
      words: [],
      createdAt: 1,
      updatedAt: 1,
    }
    const seen: SentenceStudy = { id: 's1', seenCount: 3, seenAt: 9, updatedAt: 9 }
    library.put('sentences', salt)
    library.put('sentenceStudy', seen)

    const backup = await exportBackup(library, files)
    const other = signedIn()
    await restoreBackup(other, api(), files, JSON.parse(JSON.stringify(backup)))
    expect(other.list('sentences')).toEqual([salt])
    expect(other.get('sentenceStudy', 's1')).toEqual(seen)
    // JSON drops undefined fields, like a backup file from before Sentences.
    await restoreBackup(other, api(), files, JSON.parse(JSON.stringify({ ...backup, sentences: undefined, sentenceStudy: undefined })))
    expect(other.count('sentences')).toBe(0)
    expect(other.count('sentenceStudy')).toBe(0)
  })

  it('leaves the library alone when the cloud cannot be reset, and says why', async () => {
    const library = signedIn()
    library.put('topics', { id: 't', name: 'Mine' })
    const offline = { reset: jest.fn(async () => { throw new OfflineError(new Error('x')) }) } as unknown as Api
    await expect(resetAllData(library, offline)).rejects.toThrow("You're offline")
    expect(library.get('topics', 't')).toBeDefined()
  })

  it('reset empties every synced table but keeps this phone’s own settings and the current Learning language', async () => {
    const library = signedIn()
    createDeck(library, { name: 'Words', language: 'de' })
    library.put('kv', { key: 'deviceSettings', value: { theme: 'dark' } })
    await resetAllData(library, api())
    expect(library.count('decks')).toBe(0)
    expect(library.outbox().map((o) => o.id)).toEqual(['learningLanguage', 'timeZone'])
    expect(library.get('kv', 'deviceSettings')).toBeDefined()
  })
})
