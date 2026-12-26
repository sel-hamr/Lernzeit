// @vitest-environment jsdom
/*
 * The Sentences page (docs/sentences.md): a User studies their Sentences one at a time, taps a word
 * for its note, searches, deletes, and adds new ones with Claude.
 */
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/db'
import { setFetch } from '@/sync/api'
import { setLearningLanguage } from '@/data/learningLanguage'
import { renderPage, type Screen, type Viewer } from '@/test/screen'
import type { GrammarTopic, Sentence, SentenceWord } from '@lernzeit/core/types'
import { DAY } from '@lernzeit/core/time'
import SentencesPage from './SentencesPage'

let screen: Screen | undefined

const NOW = new Date(2026, 9, 14, 12).getTime()

const note = (word: string, extra: Partial<SentenceWord> = {}): SentenceWord => ({
  word,
  baseForm: word.toLowerCase(),
  partOfSpeech: 'word',
  translation: `${word} in English`,
  meaning: `What ${word} means.`,
  whyHere: { form: `Why ${word} looks like this.`, position: `Why ${word} sits here.` },
  ...extra,
})

const dativ: GrammarTopic = { id: 'g-dativ', title: 'Der Dativ', group: 'Cases', rule: '', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }

/** Seen before; it comes after the ones never seen. */
const salt: Sentence = {
  id: 'salt',
  german: 'Gib mir das Salz.',
  translation: 'Pass me the salt.',
  source: "Dinner at Anna's",
  grammar: [{ rule: 'The person who receives takes the Dativ.', why: 'You get the salt: mir.', grammarTopicId: 'g-dativ' }],
  words: [
    note('Gib'),
    note('mir', { meaning: 'me, to me', whyHere: { form: 'Dativ of ich: the person who receives', position: 'before das Salz', grammarTopicId: 'g-dativ' } }),
    note('das'),
    note('Salz'),
  ],
  createdAt: NOW - 10 * DAY,
  updatedAt: NOW - 10 * DAY,
}

/** Never seen and the newest, so it shows first. */
const train: Sentence = {
  id: 'train',
  german: 'Steigst du hier ein?',
  translation: 'Are you getting on here?',
  grammar: [{ rule: 'A separable verb sends its prefix to the end.', why: 'ein goes last.', grammarTopicId: 'deleted-topic' }],
  words: [note('Steigst', { alsoTap: ['ein'], baseForm: 'einsteigen' }), note('du'), note('hier')],
  createdAt: NOW - DAY,
  updatedAt: NOW - DAY,
}

/** Answers the connected-apps question as the cloud would: `apps` Claude connections. */
function cloudWith(apps: number) {
  setFetch(async () => new Response(JSON.stringify(Array.from({ length: apps }, (_, i) => ({ id: `app-${i}`, clientName: 'Claude', createdAt: 1 }))), { status: 200 }))
}

const show = async (viewer: Viewer = 'normal') => {
  screen = await renderPage(createElement(SentencesPage), { viewer, path: '/sentences' })
  return screen
}

const text = () => screen?.container.textContent ?? ''

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  cloudWith(1)
  await db.open()
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  setFetch()
  vi.useRealTimers()
  await Promise.all(db.tables.map((table) => table.clear()))
})

describe('with no Sentences', () => {
  it('explains them and opens Claude when it is connected', async () => {
    const page = await show()
    await page.findText('No German sentences yet')
    await page.findText('Give Claude a German sentence and it saves it here, corrected, with a note on every word.')
    await vi.waitFor(() => expect(page.controls()).toContain('Open Claude'))
    // One way on, and what a saved Sentence looks like.
    expect(page.controls()).not.toContain('Add with Claude')
    expect(text()).toContain('Ich gebe dem Kind einen Apfel.')
  })

  it('opens Claude with a sentence of the current Learning language', async () => {
    await setLearningLanguage('fr')
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const page = await show()
    await page.findText('No French sentences yet')
    await page.findText('Give Claude a French sentence and it saves it here, corrected, with a note on every word.')
    await page.findText('Claude opens with “Save this French sentence to Lernzeit:”.')
    await page.click('Open Claude')
    const url = `https://claude.ai/new?q=${encodeURIComponent('Save this French sentence to Lernzeit: ')}`
    expect(open.mock.calls).toEqual([[url, '_blank', 'noopener']])
    open.mockRestore()
  })

  it('asks to connect Claude first when it is not connected', async () => {
    cloudWith(0)
    const page = await show()
    await vi.waitFor(() => expect(page.controls()).toContain('Connect Claude'))
    expect(page.controls()).not.toContain('Open Claude')
    expect(page.controls()).not.toContain('Add with Claude')
  })
})

describe('adding another Sentence', () => {
  beforeEach(() => db.sentences.put(train))

  it('opens Claude from the header', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const page = await show()
    await page.findText('Are you getting on here?')
    await vi.waitFor(() => expect(page.controls()).toContain('Add with Claude'))
    await page.click('Add with Claude')
    expect(open).toHaveBeenCalledWith(`https://claude.ai/new?q=${encodeURIComponent('Save this German sentence to Lernzeit: ')}`, '_blank', 'noopener')
    open.mockRestore()
  })

  it('says that Claude has to be connected, while it is not', async () => {
    cloudWith(0)
    const page = await show()
    await page.findText('Connect Claude to add more')
    expect(page.controls()).not.toContain('Add with Claude')
  })
})

describe('studying', () => {
  beforeEach(async () => {
    await db.sentences.bulkPut([salt, train])
    await db.sentenceStudy.put({ id: 'salt', seenCount: 4, seenAt: NOW - 3 * DAY, updatedAt: NOW - 3 * DAY })
    // Left behind by a Sentence deleted on another device.
    await db.sentenceStudy.put({ id: 'gone', seenCount: 9, seenAt: NOW - 30 * DAY, updatedAt: NOW - 30 * DAY })
    await db.grammarTopics.put(dativ)
  })

  it('shows never-seen Sentences first, and Next and Previous move between them', async () => {
    const page = await show()
    await page.findText('Are you getting on here?')
    expect(text()).toContain('New')
    expect(text()).toContain('1 of 2')
    await page.click('Next')
    await page.findText('Pass me the salt.')
    expect(text()).toContain("Dinner at Anna's")
    expect(text()).toContain('The person who receives takes the Dativ.')
    expect(text()).toContain('Seen 4 times · last 3 days ago')
    expect(text()).toContain('2 of 2')
    await page.click('Previous')
    await page.findText('Are you getting on here?')
  })

  it('counts a Sentence on screen as seen', async () => {
    const page = await show()
    await page.findText('Are you getting on here?')
    await vi.waitFor(async () => expect((await db.sentenceStudy.get('train'))?.seenCount).toBe(1))
    expect((await db.sentenceStudy.get('train'))!.seenAt).toBeGreaterThanOrEqual(NOW)
    // It still says how it was before this showing.
    await page.findText('New')
    expect(text()).not.toContain('Seen once')
  })

  it("opens a word's note inside the card, with its grammar topic while the topic exists", async () => {
    const page = await show()
    await page.findText('Are you getting on here?')
    // The link to a deleted topic is not shown.
    expect(page.controls()).not.toContain('deleted-topic')
    await page.click('ein')
    await page.findText('Steigst … ein')
    expect(text()).toContain('Why Steigst looks like this.')

    await page.click('Next')
    await page.findText('Pass me the salt.')
    await page.click('mir')
    await page.findText('Dativ of ich: the person who receives')
    expect(text()).toContain('before das Salz')
    expect(page.controls().filter((name) => name === 'Der Dativ')).toHaveLength(2)
  })

  it('offers to add a word without a card to those who can change the Library only', async () => {
    for (const [viewer, offered] of [['normal', false], ['admin', true]] as const) {
      const page = await show(viewer)
      await page.findText('Are you getting on here?')
      await page.click('hier')
      await page.findText('Why hier looks like this.')
      expect(page.controls().includes('Add to a deck'), viewer).toBe(offered)
      page.unmount()
      // Seen once: put it first again for the next viewer.
      await db.sentenceStudy.delete('train')
    }
    screen = undefined
  })

  it('narrows Previous and Next to the Sentences that match the search', async () => {
    const page = await show()
    await page.findText('Are you getting on here?')
    await page.fill('input[type="search"]', 'salt')
    await page.findText('Pass me the salt.')
    expect(text()).toContain('1 of 1 matching')
  })

  it('deletes a Sentence with its study record after asking, then shows the next', async () => {
    const page = await show()
    await page.findText('Are you getting on here?')
    await page.click('More')
    await page.click('Delete')
    await page.findText('Delete this sentence?')
    await page.click('Delete')
    await page.findText('Pass me the salt.')
    expect(await db.sentences.get('train')).toBeUndefined()
    expect(await db.sentenceStudy.get('train')).toBeUndefined()
    expect(text()).toContain('1 of 1')
  })

  it('shows the first Sentence after deleting the last, as Next would', async () => {
    const bread: Sentence = { ...train, id: 'bread', german: 'Das Brot ist frisch.', translation: 'The bread is fresh.', words: [], createdAt: NOW - 5 * DAY }
    await db.sentences.put(bread)
    const page = await show()
    await page.findText('Are you getting on here?')
    await page.click('Next')
    await page.findText('The bread is fresh.')
    await page.click('Next')
    await page.findText('Pass me the salt.')
    await page.click('More')
    await page.click('Delete')
    await page.findText('Delete this sentence?')
    await page.click('Delete')
    await page.findText('Are you getting on here?')
    expect(await db.sentences.get('salt')).toBeUndefined()
  })
})

describe('a French Sentence', () => {
  const ecole: Sentence = {
    id: 'ecole',
    language: 'fr',
    german: 'J’aime l’école.',
    translation: 'I love school.',
    grammar: [{ rule: 'le and la drop their vowel before a vowel.', why: 'école starts with é.' }],
    // The notes write the straight apostrophe, the Sentence the curly one.
    words: [note("J'", { baseForm: 'je' }), note('aime'), note("l'"), note('école')],
    createdAt: NOW,
    updatedAt: NOW,
  }

  beforeEach(async () => {
    await setLearningLanguage('fr')
    await db.sentences.put(ecole)
    await db.decks.put({ id: 'mots', name: 'Mots', language: 'fr', newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1 })
    await db.cards.bulkPut([
      { id: 'c-ecole', deckId: 'mots', type: 'word', german: "l'école", english: 'school', nounGender: 'f', partOfSpeech: 'noun', tags: [], createdAt: 1, updatedAt: 1 },
      { id: 'c-je', deckId: 'mots', type: 'word', german: 'je', english: 'I', partOfSpeech: 'pronoun', tags: [], createdAt: 1, updatedAt: 1 },
    ])
  })

  it('has a note on each elided word, and links the words to their French cards', async () => {
    const page = await show()
    await page.findText('I love school.')
    // J’ and l’ are words of their own.
    expect(page.controls()).toEqual(expect.arrayContaining(['J’', 'aime', 'l’', 'école']))
    await page.click('école')
    await page.findText('Show card')
    await page.click('J’')
    await page.findText('Show card')
  })
})
