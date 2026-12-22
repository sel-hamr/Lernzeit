// @vitest-environment jsdom
/*
 * The card editor holds what each Learning language needs (docs/languages.md, "Cards"): a Noun / Verb /
 * Adjective / Other picker shows only that Kind's fields, typing an article sets the Kind, and a card
 * that does not fit its language is not saved.
 */
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/db'
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Deck } from '@lernzeit/core/types'
import { renderPage, type Screen } from '@/test/screen'
import type { CardEditorRequest } from '@/app/ui'
import { CardEditorDialog } from './CardEditor'

const deck = (id: string, language?: LanguageCode): Deck => ({
  id, name: id, language, newPerDay: 10, reviewsPerDay: 100, directions: { imageToDe: false, enToDe: true, deToEn: false }, order: 0, createdAt: 1,
})

let screen: Screen | undefined

beforeEach(async () => {
  await db.open()
  await db.decks.bulkPut([deck('Wörter'), deck('Mots', 'fr'), deck('Words', 'en')])
})

afterEach(async () => {
  screen?.unmount()
  screen = undefined
  await Promise.all(db.tables.map((table) => table.clear()))
})

const open = async (request: CardEditorRequest) => {
  screen = await renderPage(createElement(CardEditorDialog, { request, onClose: () => {} }), { viewer: 'admin' })
  await screen.findText('Kind')
  return screen
}
const field = (selector: string) => screen!.container.querySelector<HTMLInputElement>(selector)
const labels = () => [...screen!.container.querySelectorAll('label')].map((l) => l.textContent)
/** The picked option of a picker, or none. */
const picked = (name: string) => screen!.container.querySelector(`[aria-label="${name}"] [aria-selected="true"]`)?.textContent ?? null
const leave = (selector: string) => act(async () => field(selector)!.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
const saved = () => db.cards.toArray()

describe('the Kind', () => {
  it('is not picked on a new card, which shows none of the Kind fields', async () => {
    await open({ deckId: 'Mots' })
    expect(picked('Kind')).toBeNull()
    expect(labels()).not.toContain('Plural')
    expect(labels()).not.toContain('Verb forms')
    expect(labels()).not.toContain('Gender')
  })

  it('comes from what an existing card holds, and a field with text stays when it changes', async () => {
    await db.cards.put({ id: 'hund', deckId: 'Wörter', type: 'word', german: 'Hund', english: 'dog', gender: 'der', plural: 'die Hunde', tags: [], createdAt: 1, updatedAt: 1 })
    await open({ cardId: 'hund' })
    expect(picked('Kind')).toBe('Noun')
    await screen!.click('Verb')
    expect(labels()).toEqual(expect.arrayContaining(['Plural', 'Verb forms', 'Present']))
    expect(field('#card-plural')!.value).toBe('die Hunde')
  })

  it('shows an adverb as Other and keeps it', async () => {
    await db.cards.put({ id: 'oft', deckId: 'Wörter', type: 'word', german: 'oft', english: 'often', partOfSpeech: 'adverb', tags: [], createdAt: 1, updatedAt: 1 })
    await open({ cardId: 'oft' })
    expect(picked('Kind')).toBe('Other')
    await screen!.click('Save changes')
    await expect.poll(async () => (await db.cards.get('oft'))?.updatedAt).toBeGreaterThan(1)
    expect((await db.cards.get('oft'))?.partOfSpeech).toBe('adverb')
  })
})

describe('German', () => {
  it('moves the article to the gender and makes the card a Noun', async () => {
    await open({ deckId: 'Wörter' })
    await screen!.fill('#card-english', 'dog')
    await screen!.fill('#card-german', 'der Hund')
    await leave('#card-german')
    expect(field('#card-german')!.value).toBe('Hund')
    expect(picked('Kind')).toBe('Noun')
    expect(picked('Gender')).toBe('der')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'Hund', gender: 'der', partOfSpeech: 'noun' }])
  })
})

describe('French', () => {
  it('keeps the article with the word, and le or la fill the gender in', async () => {
    await open({ deckId: 'Mots' })
    await screen!.fill('#card-english', 'apple')
    await screen!.fill('#card-german', 'la pomme')
    await leave('#card-german')
    expect(field('#card-german')!.value).toBe('la pomme')
    expect(picked('Kind')).toBe('Noun')
    expect(picked('Gender')).toBe('feminine')
    expect(labels()).toContain('Plural')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'la pomme', nounGender: 'f', partOfSpeech: 'noun' }])
    expect((await saved())[0].gender).toBeUndefined()
  })

  it('lets the gender of l’ be picked, or stay empty', async () => {
    await open({ deckId: 'Mots' })
    await screen!.fill('#card-english', 'school')
    await screen!.fill('#card-german', "l'école")
    await leave('#card-german')
    expect(picked('Gender')).toBe('—')
    await screen!.click('feminine')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: "l'école", nounGender: 'f' }])
  })

  it('refuses a gender that the article contradicts', async () => {
    await open({ deckId: 'Mots' })
    await screen!.fill('#card-english', 'dog')
    await screen!.click('Noun')
    await screen!.click('feminine')
    await screen!.fill('#card-german', 'le chien')
    await screen!.click('Add card')
    await screen!.findText('“le chien” is masculine: its nounGender is m.')
    expect(await saved()).toEqual([])
  })

  it('conjugates a Verb in four tenses for je to ils/elles', async () => {
    await open({ deckId: 'Mots' })
    await screen!.click('Verb')
    expect(labels()).toEqual(expect.arrayContaining(['Verb forms', 'Présent', 'Passé composé', 'Imparfait', 'Futur simple']))
    expect(screen!.container.textContent).toContain('je, tu, il/elle/on, nous, vous, ils/elles')
    await screen!.fill('#card-english', 'to go')
    await screen!.fill('#card-german', 'aller')
    await screen!.fill('#card-future', 'irai, iras, ira, irons, irez, iront')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'aller', partOfSpeech: 'verb', conjugation: { future: 'irai, iras, ira, irons, irez, iront' } }])
  })

  it('gives an Adjective its feminine', async () => {
    await open({ deckId: 'Mots' })
    await screen!.click('Adjective')
    await screen!.fill('#card-english', 'beautiful')
    await screen!.fill('#card-german', 'beau')
    await screen!.fill('#card-feminine', 'belle')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'beau', feminine: 'belle', partOfSpeech: 'adjective' }])
  })
})

describe('English', () => {
  it('drops the article of a Noun, and has no gender', async () => {
    await open({ deckId: 'Words' })
    await screen!.click('Noun')
    expect(labels()).not.toContain('Gender')
    await screen!.fill('#card-english', 'كلب')
    await screen!.fill('#card-german', 'the dog')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'dog', partOfSpeech: 'noun' }])
  })

  it('gives a Verb its forms only, and drops to', async () => {
    await open({ deckId: 'Words' })
    await screen!.click('Verb')
    expect(labels()).toContain('Verb forms')
    expect(labels()).not.toContain('Present')
    await screen!.fill('#card-english', 'ذهب')
    await screen!.fill('#card-german', 'to go')
    await leave('#card-german')
    expect(field('#card-german')!.value).toBe('go')
  })

  it('keeps "to" and "the" with no Kind', async () => {
    await open({ deckId: 'Words' })
    await screen!.fill('#card-english', 'إلى الأبد')
    await screen!.fill('#card-german', 'to the end')
    await screen!.click('Add card')
    await expect.poll(saved).toMatchObject([{ german: 'to the end' }])
  })

  it('refuses a gender, which only an older card can hold', async () => {
    await db.cards.put({ id: 'dog', deckId: 'Words', type: 'word', german: 'dog', english: 'كلب', gender: 'der', tags: [], createdAt: 1, updatedAt: 1 })
    await open({ cardId: 'dog' })
    await screen!.click('Save changes')
    await screen!.findText('English nouns have no gender: leave it out, and write the word without an article, like dog.')
    await screen!.click('—')
    await screen!.click('Save changes')
    await expect.poll(async () => (await db.cards.get('dog'))?.gender).toBeUndefined()
  })
})
