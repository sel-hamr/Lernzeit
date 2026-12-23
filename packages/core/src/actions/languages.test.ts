/*
 * Claude's tools with several Learning languages (docs/languages.md, "Claude (MCP)"): the tools that
 * add material name its language, the list tools read the current one, another or all, and names are
 * looked up inside one language.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { NewSentence, NewSentenceWord } from '../protocol'
import type { Deck, GrammarTopic, Question, Sentence, Story } from '../types'
import { expectCode, makeStore } from './fixture.test-utils'
import { runAction } from './index'

let store: ReturnType<typeof makeStore>

beforeEach(() => {
  store = makeStore()
})

const setCurrent = async (value: string) => {
  store.put('kv', { key: 'learningLanguage', value })
  await store.commit()
}

describe('the tools that add material', () => {
  it.each([
    ['create_deck', { name: 'Food' }],
    ['create_story', { title: 'Le café', text: 'Je bois un café.' }],
    ['create_questions', { set: 'Travail', questions: [{ question: 'Tu travailles où ?' }] }],
    ['add_grammar', { topic: 'Les articles', rule: 'le, la, les' }],
    ['create_sentences', { sentences: [] }],
  ] as const)('%s refuses a call that names no language, or an unknown one, and saves nothing', async (action, params) => {
    const missing = await expectCode(runAction(store, action, params as never), 'invalid_input')
    expect(missing.message).toBe('Name the Learning language in language: de (German), fr (French) or en (English).')
    await expectCode(runAction(store, action, { ...params, language: 'es' } as never), 'invalid_input')
    expect(store.committed).toEqual([])
  })

  it('never write the current Learning language, so the first screen still asks a new User', async () => {
    await runAction(store, 'create_deck', { language: 'fr', name: 'Animaux' })
    await runAction(store, 'create_story', { language: 'fr', title: 'Le café', text: 'Je bois un café.' })
    await runAction(store, 'create_questions', { language: 'fr', set: 'Travail', questions: [{ question: 'Tu travailles où ?' }] })
    await runAction(store, 'add_grammar', { language: 'fr', topic: 'Les articles', rule: 'le, la, les' })
    expect(store.committed.some((c) => c.tbl === 'kv')).toBe(false)
    // And they keep reading German until the User picks.
    expect((await runAction(store, 'list_decks', {})).language).toBe('de')
  })
})

describe('Decks', () => {
  it('are made in their language, with names unique inside it', async () => {
    const french = await runAction(store, 'create_deck', { language: 'fr', name: 'My Words' })
    expect(french).toMatchObject({ created: true, deck: { name: 'My Words', language: 'fr', cards: 0 } })
    expect(await store.get<Deck>('decks', french.deck.id)).toMatchObject({ language: 'fr' })
    expect(await runAction(store, 'create_deck', { language: 'fr', name: 'my words' })).toMatchObject({ created: false, deck: { id: french.deck.id } })
    expect(await runAction(store, 'create_deck', { language: 'de', name: 'my words' })).toMatchObject({ created: false, deck: { id: 'my-words' } })
  })

  it('are listed in the current language, another or all, with how many the others have', async () => {
    await runAction(store, 'create_deck', { language: 'fr', name: 'Animaux' })
    expect(await runAction(store, 'list_decks', {})).toMatchObject({ language: 'de', otherLanguages: { fr: 1, en: 0 } })
    await setCurrent('fr')
    const french = await runAction(store, 'list_decks', {})
    expect(french).toMatchObject({ language: 'fr', otherLanguages: { de: 4, en: 0 } })
    expect(french.decks.map((d) => `${d.name} (${d.language})`)).toEqual(['Animaux (fr)'])
    expect((await runAction(store, 'list_decks', { language: 'en' })).decks).toEqual([])
    const all = await runAction(store, 'list_decks', { language: 'all' })
    expect(all.decks).toHaveLength(5)
    expect(all).not.toHaveProperty('otherLanguages')
  })

  it('named in several languages are refused with each id and language, and an id works', async () => {
    const french = await runAction(store, 'create_deck', { language: 'fr', name: 'My Words' })
    const error = await expectCode(runAction(store, 'delete_deck', { deck: 'My Words', cardCount: 0 }), 'invalid_input')
    expect(error.message).toBe(`"My Words" is a deck in more than one language: my-words (German), ${french.deck.id} (French). Use its id.`)
    expect(await runAction(store, 'delete_deck', { deck: french.deck.id, cardCount: 0 })).toEqual({ deck: 'My Words', deletedCards: 0 })
  })
})

describe('stories', () => {
  const text = 'Je bois un café.'

  it('are saved in their language, and the same text in another language is a new story', async () => {
    const french = await runAction(store, 'create_story', { language: 'fr', title: 'Le café', text, translation: 'I drink a coffee.' })
    expect(french.story).toMatchObject({ language: 'fr', title: 'Le café' })
    expect(await store.get<Story>('stories', french.story.id)).toMatchObject({ language: 'fr' })
    expect(await runAction(store, 'create_story', { language: 'fr', title: 'Le café', text })).toMatchObject({ created: false, story: { id: french.story.id } })
    expect(await runAction(store, 'create_story', { language: 'en', title: 'Le café', text, translation: 'أشرب قهوة.' })).toMatchObject({ created: true })
  })

  it('refuse a translation in the wrong script', async () => {
    const arabic = await expectCode(runAction(store, 'create_story', { language: 'fr', title: 'Le café', text, translation: 'أشرب قهوة.' }), 'invalid_input')
    expect(arabic.message).toBe('The translation: French material has its meaning in English, with no Arabic letters. Nothing was saved.')
    const english = await expectCode(runAction(store, 'create_story', { language: 'en', title: 'Coffee', text: 'I drink coffee.', translation: 'I drink coffee.' }), 'invalid_input')
    expect(english.message).toBe('The translation: English material has its meaning in Arabic. Nothing was saved.')
    expect(store.committed).toEqual([])
  })

  it('are listed by language, and a title used in several languages is refused with each id', async () => {
    const french = await runAction(store, 'create_story', { language: 'fr', title: 'Le café', text })
    const german = await runAction(store, 'create_story', { language: 'de', title: 'Le café', text: 'Ich trinke einen Kaffee.' })
    await setCurrent('fr')
    const listed = await runAction(store, 'list_stories', {})
    expect(listed).toMatchObject({ language: 'fr', otherLanguages: { de: 1, en: 0 }, total: 1 })
    expect(listed.stories[0]).toMatchObject({ id: french.story.id, language: 'fr' })
    const error = await expectCode(runAction(store, 'read_story', { story: 'le café' }), 'invalid_input')
    expect(error.message).toMatch(/^"le café" is a story title in more than one language: .* Use its id.$/)
    expect(error.message).toContain(`${german.story.id} (German)`)
    expect(error.message).toContain(`${french.story.id} (French)`)
    expect(await runAction(store, 'read_story', { story: french.story.id })).toMatchObject({ language: 'fr', text })
  })
})

describe('questions', () => {
  it('are saved in their language, with sets and duplicates inside it', async () => {
    await runAction(store, 'create_questions', { language: 'fr', set: 'Sich vorstellen', questions: [{ question: 'Wie heißt du?', meaning: 'What is your name?' }] })
    const french = (await store.list<Question>('questions')).filter((q) => q.language === 'fr')
    expect(french).toMatchObject([{ set: 'Sich vorstellen', question: 'Wie heißt du?', english: 'What is your name?' }])
    await setCurrent('fr')
    const listed = await runAction(store, 'list_questions', {})
    expect(listed).toMatchObject({ language: 'fr', otherLanguages: { de: 3, en: 0 }, sets: [{ name: 'Sich vorstellen', questions: 1 }], total: 1 })
    expect(listed.questions[0]).toMatchObject({ language: 'fr', meaning: 'What is your name?' })
  })
})

describe('grammar topics', () => {
  it('are saved in their language, and a title is looked up inside it', async () => {
    const dativ = await runAction(store, 'add_grammar', { language: 'de', topic: 'Articles', rule: 'der, die, das' })
    const french = await runAction(store, 'add_grammar', { language: 'fr', topic: 'Articles', rule: 'le, la, les', examples: [{ text: 'le chien', meaning: 'the dog' }] })
    expect(french).toMatchObject({ created: true, topic: { language: 'fr' } })
    expect(await store.get<GrammarTopic>('grammarTopics', french.topic.id)).toMatchObject({ language: 'fr', examples: [{ de: 'le chien', en: 'the dog' }] })
    expect(await runAction(store, 'add_grammar', { language: 'fr', topic: 'articles', exercises: [{ text: 'Je vois {{le|la}} chien.', meaning: 'I see the dog.' }] })).toMatchObject({
      created: false,
      added: 1,
      topic: { id: french.topic.id },
    })
    const listed = await runAction(store, 'list_grammar_topics', { language: 'fr' })
    expect(listed).toMatchObject({ language: 'fr', otherLanguages: { de: 1, en: 0 } })
    expect(listed.topics.map((t) => t.id)).toEqual([french.topic.id])
    const error = await expectCode(runAction(store, 'read_grammar_topic', { topic: 'Articles' }), 'invalid_input')
    expect(error.message).toContain(`${dativ.topic.id} (German)`)
    expect(error.message).toContain(`${french.topic.id} (French)`)
    const read = await runAction(store, 'read_grammar_topic', { topic: french.topic.id })
    expect(read).toMatchObject({ language: 'fr', examples: [{ text: 'le chien', meaning: 'the dog' }], exercises: [{ text: 'Je vois {{le|la}} chien.', meaning: 'I see the dog.' }] })
  })
})

describe('Sentences', () => {
  const note = (word: string, extra: Partial<NewSentenceWord> = {}): NewSentenceWord => ({
    word,
    baseForm: word.toLowerCase(),
    partOfSpeech: 'word',
    translation: word,
    meaning: `What ${word} means.`,
    whyHere: { form: 'Its form.', position: 'Its place.' },
    ...extra,
  })
  const sentence = (text: string, translation: string): NewSentence => ({
    text,
    translation,
    grammar: [{ rule: 'A rule.', why: 'Why.' }],
    words: text
      .replace(/[.!?]/g, '')
      .split(' ')
      .filter(Boolean)
      .map((w) => note(w)),
  })

  it('are saved in their language, with duplicates looked for inside it', async () => {
    const first = await runAction(store, 'create_sentences', { language: 'fr', sentences: [sentence('Taxi !', 'Taxi!')] })
    expect(await store.get<Sentence>('sentences', first.saved[0].id)).toMatchObject({ language: 'fr', german: 'Taxi !' })
    const again = await runAction(store, 'create_sentences', { language: 'fr', sentences: [sentence('Taxi !', 'Taxi!')] })
    expect(again).toEqual({ saved: [], skipped: [{ text: 'Taxi !', existingId: first.saved[0].id }] })
    const english = await runAction(store, 'create_sentences', { language: 'en', sentences: [sentence('Taxi!', 'تاكسي!')] })
    expect(english.saved).toHaveLength(1)

    await setCurrent('en')
    expect(await runAction(store, 'list_sentences', {})).toMatchObject({ language: 'en', otherLanguages: { de: 0, fr: 1 }, total: 1, sentences: [{ language: 'en', text: 'Taxi!' }] })
    const error = await expectCode(runAction(store, 'read_sentence', { sentence: 'taxi' }), 'invalid_input')
    expect(error.message).toContain(`${first.saved[0].id} (French)`)
    expect(error.message).toContain(`${english.saved[0].id} (English)`)
  })

  it('refuse a translation in the wrong script, naming the Sentence', async () => {
    const error = await expectCode(runAction(store, 'create_sentences', { language: 'en', sentences: [sentence('I am here.', 'I am here.')] }), 'invalid_input')
    expect(error.message).toBe('Sentence 1 ("I am here."): the translation: English material has its meaning in Arabic.')
  })

  it('keep their language: update_sentence refuses another one', async () => {
    const { saved } = await runAction(store, 'create_sentences', { language: 'fr', sentences: [sentence('Je suis là.', 'I am here.')] })
    const error = await expectCode(runAction(store, 'update_sentence', { sentence: saved[0].id, language: 'de', ...sentence('Ich bin da.', 'I am here.') }), 'invalid_input')
    expect(error.message).toMatch(/^"Je suis là." is a French sentence, and a sentence keeps its language\. Nothing changed\./)
    expect(await runAction(store, 'update_sentence', { sentence: saved[0].id, language: 'fr', ...sentence('Je suis ici.', 'I am here.') })).toMatchObject({ language: 'fr', text: 'Je suis ici.' })
  })

  it('link only grammar topics of their own language', async () => {
    await runAction(store, 'add_grammar', { language: 'de', topic: 'Der Dativ', rule: 'mir, dir' })
    const linked = { ...sentence('Je suis là.', 'I am here.'), grammar: [{ rule: 'A rule.', why: 'Why.', grammarTopic: 'Der Dativ' }] }
    const error = await expectCode(runAction(store, 'create_sentences', { language: 'fr', sentences: [linked] }), 'grammar_topic_not_found')
    expect(error.message).toBe('There is no French grammar topic "Der Dativ". Topics: none.')
  })
})
