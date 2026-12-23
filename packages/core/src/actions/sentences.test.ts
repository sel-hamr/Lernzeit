import { beforeEach, describe, expect, it } from 'vitest'
import type { NewSentence, NewSentenceWord } from '../protocol'
import type { GrammarTopic, Sentence, SentenceStudy } from '../types'
import { expectCode, makeStore, NOW } from './fixture.test-utils'
import { runAction } from './index'

let store: ReturnType<typeof makeStore>

const dativ: GrammarTopic = { id: 'g-dativ', title: 'Der Dativ', english: 'The dative', group: 'Cases', rule: '', examples: [], exercises: [], createdAt: 1, updatedAt: 1 }
const fragen: GrammarTopic = { id: 'g-fragen', title: 'Ja/Nein-Fragen', group: 'Sentences', rule: '', examples: [], exercises: [], createdAt: 2, updatedAt: 2 }

beforeEach(() => {
  store = makeStore()
  store.put('grammarTopics', dativ)
  store.put('grammarTopics', fragen)
})

/** A short note on `word`, complete as the tools ask. */
const note = (word: string, extra: Partial<NewSentenceWord> = {}): NewSentenceWord => ({
  word,
  baseForm: word.toLowerCase(),
  partOfSpeech: 'word',
  translation: word,
  meaning: `What ${word} means.`,
  whyHere: { form: `Why ${word} looks like this.`, position: `Why ${word} sits here.` },
  ...extra,
})

/** "Kannst du mir bitte das Salz geben?", with a note on every word. */
const salt = (extra: Partial<NewSentence> = {}): NewSentence => ({
  text: 'Kannst du mir bitte das Salz geben?',
  translation: 'Can you pass me the salt, please?',
  source: "Dinner at Anna's",
  grammar: [
    { rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can do it.', grammarTopic: 'Ja/Nein-Fragen' },
    { rule: 'The person who receives takes the Dativ.', why: 'You get the salt: mir.' },
  ],
  words: [
    note('Kannst', { baseForm: 'können', partOfSpeech: 'verb', forms: 'kann, konnte, hat gekonnt' }),
    note('du'),
    note('mir', {
      baseForm: 'ich',
      partOfSpeech: 'pronoun',
      translation: 'me, to me',
      whyHere: { form: 'Dativ of ich: the person who receives', position: 'before das Salz: a pronoun comes before a noun', grammarTopic: 'g-dativ' },
    }),
    note('bitte'),
    note('das'),
    note('Salz', { baseForm: 'Salz', partOfSpeech: 'noun', gender: 'das', tip: 'Like salt, with a z.' }),
    note('geben', { baseForm: 'geben', partOfSpeech: 'verb' }),
  ],
  ...extra,
})

const saved = () => store.list<Sentence>('sentences')

describe('create_sentences', () => {
  it("saves a Sentence with a note on every word to the User's own Progress, linked to grammar topics by id", async () => {
    const result = await runAction(store, 'create_sentences', { language: 'de', sentences: [salt()] })
    expect(result).toEqual({ saved: [{ id: expect.any(String), text: 'Kannst du mir bitte das Salz geben?' }], skipped: [] })
    const [sentence] = await saved()
    expect(sentence).toMatchObject({
      id: result.saved[0].id,
      german: 'Kannst du mir bitte das Salz geben?',
      translation: 'Can you pass me the salt, please?',
      source: "Dinner at Anna's",
      grammar: [
        { rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can do it.', grammarTopicId: 'g-fragen' },
        { rule: 'The person who receives takes the Dativ.', why: 'You get the salt: mir.' },
      ],
      createdAt: NOW,
      updatedAt: NOW,
    })
    expect(sentence.grammar[1]).not.toHaveProperty('grammarTopicId')
    expect(sentence.words.map((w) => w.word)).toEqual(['Kannst', 'du', 'mir', 'bitte', 'das', 'Salz', 'geben'])
    expect(sentence.words[2]).toEqual({
      word: 'mir',
      baseForm: 'ich',
      partOfSpeech: 'pronoun',
      translation: 'me, to me',
      meaning: 'What mir means.',
      whyHere: { form: 'Dativ of ich: the person who receives', position: 'before das Salz: a pronoun comes before a noun', grammarTopicId: 'g-dativ' },
    })
    expect(sentence.words[5]).toMatchObject({ gender: 'das', tip: 'Like salt, with a z.' })
    expect(await store.count('sentenceStudy')).toBe(0)
  })

  describe('a note on every word', () => {
    const plain = (german: string, words: string[]) => salt({ text: german, grammar: [{ rule: 'A rule.', why: 'Why.' }], words: words.map((w) => note(w)) })

    it('takes one note per occurrence, skips punctuation, counts a hyphenated word as one, and lets alsoTap cover a separable verb', async () => {
      const { saved: ok } = await runAction(store, 'create_sentences', {
      language: 'de',
        sentences: [
          plain('Das ist das Buch.', ['Das', 'ist', 'das', 'Buch']),
          plain('Schreib mir eine E-Mail, bitte!', ['Schreib', 'mir', 'eine', 'E-Mail', 'bitte']),
          salt({ text: 'Er steigt in den Bus ein.', words: [note('Er'), note('steigt', { alsoTap: ['ein'] }), note('in'), note('den'), note('Bus')] }),
        ],
      })
      expect(ok).toHaveLength(3)
      expect((await saved()).find((s) => s.german.startsWith('Er'))?.words[1]).toMatchObject({ word: 'steigt', alsoTap: ['ein'] })
    })

    it('refuses the whole call, naming the Sentence and the word without a note', async () => {
      const error = await expectCode(
        runAction(store, 'create_sentences', {
      language: 'de',
          sentences: [salt(), plain('Das ist das Buch.', ['Das', 'ist', 'Buch'])],
        }),
        'invalid_input',
      )
      expect(error.message).toMatch(/Sentence 2/)
      expect(error.message).toMatch(/"das"/)
      expect(await saved()).toEqual([])
    })

    it('refuses notes out of sentence order, a note on a word the Sentence does not have, and an alsoTap word that is not later in it', async () => {
      const refused = async (sentence: NewSentence, word: RegExp) => {
        const error = await expectCode(runAction(store, 'create_sentences', { language: 'de', sentences: [sentence] }), 'invalid_input')
        expect(error.message).toMatch(/Sentence 1/)
        expect(error.message).toMatch(word)
      }
      await refused(plain('Ich esse gern.', ['Ich', 'gern', 'esse']), /"esse"/)
      await refused(plain('Ich esse gern.', ['Ich', 'esse', 'gern', 'Brot']), /"Brot"/)
      await refused(salt({ text: 'Er steigt ein.', words: [note('Er'), note('steigt', { alsoTap: ['aus'] })] }), /"aus"/)
      expect(await saved()).toEqual([])
    })
  })

  it('links a grammar topic by its title in any case, and refuses the whole call for one it cannot find, listing the real ones', async () => {
    const ich = (grammarTopic: string) =>
      salt({ text: 'Ich bin da.', words: [note('Ich'), note('bin', { whyHere: { form: 'sein.', position: 'second.', grammarTopic } }), note('da')] })
    await runAction(store, 'create_sentences', { language: 'de', sentences: [ich(' der dativ ')] })
    expect((await saved())[0].words[1].whyHere.grammarTopicId).toBe('g-dativ')

    await store.remove('sentences', (await saved())[0].id)
    const error = await expectCode(runAction(store, 'create_sentences', { language: 'de', sentences: [salt(), ich('Konjunktiv')] }), 'grammar_topic_not_found')
    expect(error.message).toMatch(/"Konjunktiv".*Der Dativ, Ja\/Nein-Fragen/)
    expect(await saved()).toEqual([])
  })

  it('skips German the User already has, or sent twice in the call, ignoring case, spaces and the final punctuation, and saves the rest', async () => {
    const ich = (german: string) => salt({ text: german, words: [note('Ich'), note('bin'), note('da')] })
    const first = await runAction(store, 'create_sentences', { language: 'de', sentences: [salt()] })
    const kept = first.saved[0].id

    const result = await runAction(store, 'create_sentences', {
      language: 'de',
      sentences: [salt({ text: '  kannst du mir bitte das Salz geben ' }), ich('Ich bin da.'), ich('ich bin da!')],
    })
    const ichId = result.saved[0]?.id
    expect(result).toEqual({
      saved: [{ id: expect.any(String), text: 'Ich bin da.' }],
      skipped: [
        { text: 'kannst du mir bitte das Salz geben', existingId: kept },
        { text: 'ich bin da!', existingId: ichId },
      ],
    })
    expect((await saved()).map((s) => s.german).sort()).toEqual(['Ich bin da.', 'Kannst du mir bitte das Salz geben?'])
  })

  describe('what a Sentence needs', () => {
    const long = (n: number) => 'x'.repeat(n)
    const [kannst, ...rest] = salt().words
    // An AI app could send anything; the type only covers well-formed calls.
    const loose = (value: unknown) => value as NewSentence

    it.each([
      ['no translation', salt({ translation: ' ' })],
      ['no grammar point', salt({ grammar: [] })],
      ['four grammar points', salt({ grammar: Array.from({ length: 4 }, () => ({ rule: 'A rule.', why: 'Why.' })) })],
      ['a grammar point without why', salt({ grammar: [{ rule: 'A rule.', why: '' }] })],
      ['a note without meaning', salt({ words: [{ ...kannst, meaning: '' }, ...rest] })],
      ['a note without a position', salt({ words: [{ ...kannst, whyHere: { form: 'Du-form.', position: ' ' } }, ...rest] })],
      ['a note without whyHere', loose({ ...salt(), words: [{ ...kannst, whyHere: undefined }, ...rest] })],
      ['a gender that is not der, die or das', salt({ words: [{ ...kannst, gender: 'den' as 'der' }, ...rest] })],
      ['German over 300 characters', salt({ text: 'Donaudampfschifffahrtsgesellschaft '.repeat(9), words: Array.from({ length: 9 }, () => note('Donaudampfschifffahrtsgesellschaft')) })],
      ['German over 40 words', salt({ text: `${'ja '.repeat(41)}`, words: Array.from({ length: 41 }, () => note('ja')) })],
      ['a translation over 300 characters', salt({ translation: long(301) })],
      ['a source over 200 characters', salt({ source: long(201) })],
      ['a note text over 300 characters', salt({ words: [{ ...kannst, tip: long(301) }, ...rest] })],
      ['no words at all', loose({ ...salt(), words: undefined })],
    ])('refuses %s, naming the Sentence, and saves nothing', async (_, sentence) => {
      const error = await expectCode(runAction(store, 'create_sentences', { language: 'de', sentences: [salt({ text: 'Ich bin da.', words: [note('Ich'), note('bin'), note('da')] }), sentence] }), 'invalid_input')
      expect(error.message).toMatch(/^Sentence 2/)
      expect(await saved()).toEqual([])
    })

    it('takes 1 to 10 Sentences a call', async () => {
      await expectCode(runAction(store, 'create_sentences', { language: 'de', sentences: [] }), 'invalid_input')
      const eleven = Array.from({ length: 11 }, (_, i) => salt({ text: `Ich bin ${'sehr '.repeat(i)}da.`, words: [] }))
      await expectCode(runAction(store, 'create_sentences', { language: 'de', sentences: eleven }), 'invalid_input')
    })

    it('keeps only the fields a note has, trimmed', async () => {
      const words = [{ ...note(' Ich '), sentence: 'Ich bin da.', grammar: { rule: 'x' }, tip: ' ' }, note('bin', { forms: ' bin, war, bin gewesen ' }), note('da')]
      await runAction(store, 'create_sentences', { language: 'de', sentences: [salt({ text: ' Ich bin da. ', source: ' ', words })] })
      const [sentence] = await saved()
      expect(sentence.german).toBe('Ich bin da.')
      expect(sentence).not.toHaveProperty('source')
      expect(sentence.words[0]).toEqual({
        word: 'Ich',
        baseForm: 'ich',
        partOfSpeech: 'word',
        translation: 'Ich',
        meaning: 'What  Ich  means.',
        whyHere: { form: 'Why  Ich  looks like this.', position: 'Why  Ich  sits here.' },
      })
      expect(sentence.words[1].forms).toBe('bin, war, bin gewesen')
    })
  })
})

/** A saved Sentence, `days` days before NOW. */
const stored = (id: string, german: string, days: number, extra: Partial<Sentence> = {}): Sentence => ({
  id,
  german,
  translation: `${german} in English`,
  grammar: [{ rule: 'A rule.', why: 'Why.' }],
  words: [],
  createdAt: NOW - days * 86_400_000,
  updatedAt: NOW - days * 86_400_000,
  ...extra,
})

describe('list_sentences', () => {
  const seen = (id: string, seenCount: number, seenAt: number): SentenceStudy => ({ id, seenCount, seenAt, updatedAt: seenAt })

  beforeEach(() => {
    store.put('sentences', stored('s-old', 'Ich gehe nach Hause.', 3, { source: 'Train home', words: [{ ...note('gehe'), baseForm: 'gehen' }] }))
    store.put('sentences', stored('s-mid', 'Kannst du mir das Salz geben?', 2, { translation: 'Can you pass me the salt?' }))
    store.put('sentences', stored('s-new', 'Gibst du mir das Buch?', 1, { words: [{ ...note('Gibst'), baseForm: 'geben' }] }))
    store.put('sentenceStudy', seen('s-mid', 4, Date.parse('2026-10-12T19:30:00+02:00')))
    // Seen on one device while another deleted its Sentence.
    store.put('sentenceStudy', seen('s-gone', 9, NOW))
  })

  it('lists them newest first, with their dates in local time and how often they were seen, without notes', async () => {
    const result = await runAction(store, 'list_sentences', {})
    expect(result.total).toBe(3)
    expect(result.offset).toBe(0)
    expect(result.sentences.map((s) => s.id)).toEqual(['s-new', 's-mid', 's-old'])
    expect(result.sentences[1]).toEqual({
      id: 's-mid',
      language: 'de',
      text: 'Kannst du mir das Salz geben?',
      translation: 'Can you pass me the salt?',
      createdAt: '2026-10-13T10:00',
      updatedAt: '2026-10-13T10:00',
      seenCount: 4,
      lastSeen: '2026-10-12T19:30',
    })
    expect(result.sentences[2]).toMatchObject({ source: 'Train home', seenCount: 0 })
    expect(result.sentences[2]).not.toHaveProperty('lastSeen')
  })

  it('searches the German, translation, source and base forms, ignoring case and accents, and pages', async () => {
    const ids = async (search: string) => (await runAction(store, 'list_sentences', { search })).sentences.map((s) => s.id)
    expect(await ids('SALZ')).toEqual(['s-mid'])
    expect(await ids('pass me')).toEqual(['s-mid'])
    expect(await ids('train')).toEqual(['s-old'])
    expect(await ids('geben')).toEqual(['s-new', 's-mid'])
    expect(await ids('gehen')).toEqual(['s-old'])
    expect(await ids('hause')).toEqual(['s-old'])

    const page = await runAction(store, 'list_sentences', { limit: 1, offset: 1 })
    expect(page).toMatchObject({ total: 3, offset: 1, sentences: [{ id: 's-mid' }] })
    await expectCode(runAction(store, 'list_sentences', { limit: 101 }), 'invalid_input')
  })
})

describe('read_sentence', () => {
  it('reads every field by id or by its German, with grammar topic links as id and title, leaving out a deleted topic', async () => {
    const { saved: [{ id }] } = await runAction(store, 'create_sentences', { language: 'de', sentences: [salt()] })
    store.put('sentenceStudy', { id, seenCount: 2, seenAt: NOW, updatedAt: NOW } satisfies SentenceStudy)
    store.remove('grammarTopics', 'g-fragen')

    const read = await runAction(store, 'read_sentence', { sentence: id })
    expect(read).toMatchObject({ id, text: 'Kannst du mir bitte das Salz geben?', source: "Dinner at Anna's", seenCount: 2, lastSeen: '2026-10-15T10:00' })
    expect(read.grammar).toEqual([
      { rule: 'The verb comes first in a yes/no question.', why: 'You ask whether someone can do it.' },
      { rule: 'The person who receives takes the Dativ.', why: 'You get the salt: mir.' },
    ])
    expect(read.words[2].whyHere).toEqual({
      form: 'Dativ of ich: the person who receives',
      position: 'before das Salz: a pronoun comes before a noun',
      grammarTopic: { id: 'g-dativ', title: 'Der Dativ' },
    })
    expect(read.words[5]).toMatchObject({ word: 'Salz', gender: 'das', tip: 'Like salt, with a z.' })

    expect(await runAction(store, 'read_sentence', { sentence: ' kannst du mir bitte das salz geben ' })).toEqual(read)
  })

  it('answers sentence_not_found for one the User does not have', async () => {
    const error = await expectCode(runAction(store, 'read_sentence', { sentence: 'Wo ist der Bahnhof?' }), 'sentence_not_found')
    expect(error.message).toMatch(/list_sentences/)
    await expectCode(runAction(store, 'read_sentence', { sentence: ' ' }), 'invalid_input')
  })
})

describe('update_sentence', () => {
  beforeEach(() => {
    store.put('sentences', stored('s-salt', 'Kannst du mir bitte das Salz geben?', 2, { source: "Dinner at Anna's" }))
    store.put('sentenceStudy', { id: 's-salt', seenCount: 3, seenAt: NOW, updatedAt: NOW } satisfies SentenceStudy)
  })

  it('keeps the Learning language of the Sentence', async () => {
    store.put('sentences', stored('s-sel', 'Passe-moi le sel.', 1, { language: 'fr' }))
    await runAction(store, 'update_sentence', { sentence: 's-sel', ...salt({ text: 'Gib mir Salz.', grammar: [{ rule: 'A rule.', why: 'Why.' }], words: [note('Gib'), note('mir'), note('Salz')] }) })
    expect(await store.get<Sentence>('sentences', 's-sel')).toMatchObject({ german: 'Gib mir Salz.', language: 'fr' })
  })

  it('rewrites the whole Sentence, keeping its id, createdAt and seen count, and returns it as read_sentence does', async () => {
    const updated = await runAction(store, 'update_sentence', {
      sentence: ' kannst du mir bitte das salz geben ',
      ...salt({ text: 'Kannst du mir das Salz geben?', source: undefined, words: salt().words.filter((w) => w.word !== 'bitte') }),
    })
    const [sentence] = await saved()
    expect(sentence).toMatchObject({ id: 's-salt', german: 'Kannst du mir das Salz geben?', createdAt: NOW - 2 * 86_400_000, updatedAt: NOW })
    expect(sentence).not.toHaveProperty('source')
    expect(sentence.words.map((w) => w.word)).toEqual(['Kannst', 'du', 'mir', 'das', 'Salz', 'geben'])
    expect(sentence.grammar[0].grammarTopicId).toBe('g-fragen')
    expect(updated).toEqual(await runAction(store, 'read_sentence', { sentence: 's-salt' }))
    expect(updated).toMatchObject({ id: 's-salt', seenCount: 3, createdAt: '2026-10-13T10:00', updatedAt: '2026-10-15T10:00' })
    expect(updated.grammar[0].grammarTopic).toEqual({ id: 'g-fragen', title: 'Ja/Nein-Fragen' })
  })

  it("refuses German that a different Sentence has with duplicate_sentence, naming it, but takes the Sentence's own German", async () => {
    store.put('sentences', stored('s-ich', 'Ich bin da.', 1))
    const error = await expectCode(runAction(store, 'update_sentence', { sentence: 's-salt', ...salt({ text: 'ich bin da!', words: [note('ich'), note('bin'), note('da')] }) }), 'duplicate_sentence')
    expect(error.message).toMatch(/s-ich/)
    expect((await store.get<Sentence>('sentences', 's-salt'))?.german).toBe('Kannst du mir bitte das Salz geben?')

    await runAction(store, 'update_sentence', { sentence: 's-salt', ...salt({ text: 'kannst du mir bitte das Salz geben', words: salt().words.map((w) => (w.word === 'Kannst' ? { ...w, word: 'kannst' } : w)) }) })
    expect((await store.get<Sentence>('sentences', 's-salt'))?.german).toBe('kannst du mir bitte das Salz geben')
  })

  it('validates the new content as on create, and answers sentence_not_found for one the User does not have, changing nothing', async () => {
    const before = await saved()
    const error = await expectCode(runAction(store, 'update_sentence', { sentence: 's-salt', ...salt({ words: salt().words.slice(1) }) }), 'invalid_input')
    expect(error.message).toMatch(/"Kannst"/)
    await expectCode(runAction(store, 'update_sentence', { sentence: 's-salt', ...salt({ grammar: [] }) }), 'invalid_input')
    await expectCode(runAction(store, 'update_sentence', { sentence: 's-salt', ...salt({ words: [{ ...salt().words[0], whyHere: { form: 'x', position: 'y', grammarTopic: 'Konjunktiv' } }, ...salt().words.slice(1)] }) }), 'grammar_topic_not_found')
    await expectCode(runAction(store, 'update_sentence', { sentence: 'Wo ist der Bahnhof?', ...salt() }), 'sentence_not_found')
    await expectCode(runAction(store, 'update_sentence', { sentence: ' ', ...salt() }), 'invalid_input')
    expect(await saved()).toEqual(before)
  })
})

describe('delete_sentences', () => {
  beforeEach(() => {
    store.put('sentences', stored('s-salt', 'Kannst du mir bitte das Salz geben?', 2))
    store.put('sentences', stored('s-ich', 'Ich bin da.', 1))
    store.put('sentences', stored('s-buch', 'Das ist das Buch.', 1))
    store.put('sentenceStudy', { id: 's-salt', seenCount: 3, seenAt: NOW, updatedAt: NOW } satisfies SentenceStudy)
    store.put('sentenceStudy', { id: 's-buch', seenCount: 1, seenAt: NOW, updatedAt: NOW } satisfies SentenceStudy)
  })

  it('deletes each Sentence by id or German with its study record, and lists the ones it cannot find', async () => {
    const result = await runAction(store, 'delete_sentences', { sentences: ['s-salt', ' ich bin da ', 's-salt', 'Wo ist der Bahnhof?'] })
    expect(result).toEqual({
      deleted: [
        { id: 's-salt', text: 'Kannst du mir bitte das Salz geben?' },
        { id: 's-ich', text: 'Ich bin da.' },
      ],
      notFound: ['Wo ist der Bahnhof?'],
    })
    expect((await saved()).map((s) => s.id)).toEqual(['s-buch'])
    expect((await store.list<SentenceStudy>('sentenceStudy')).map((s) => s.id)).toEqual(['s-buch'])
  })

  it('takes 1 to 100 Sentences a call', async () => {
    await expectCode(runAction(store, 'delete_sentences', { sentences: [] }), 'invalid_input')
    await expectCode(runAction(store, 'delete_sentences', { sentences: Array.from({ length: 101 }, (_, i) => `s-${i}`) }), 'invalid_input')
    expect(await saved()).toHaveLength(3)
  })
})

describe('notes on a French or English Sentence', () => {
  const french = (words: NewSentenceWord[]): NewSentence => ({ text: 'Je mange la pomme.', translation: 'I eat the apple.', grammar: [{ rule: 'A rule.', why: 'Why.' }], words })
  const words = (pomme: Partial<NewSentenceWord>) => [note('Je'), note('mange'), note('la'), note('pomme', { baseForm: 'la pomme', partOfSpeech: 'noun', ...pomme })]

  beforeEach(() => store.put('sentences', stored('s-fr', 'Je mange une pomme.', 1, { language: 'fr' })))

  it('take nounGender in French', async () => {
    await runAction(store, 'update_sentence', { sentence: 's-fr', ...french(words({ nounGender: 'f' })) })
    expect((await store.get<Sentence>('sentences', 's-fr'))!.words[3]).toMatchObject({ baseForm: 'la pomme', nounGender: 'f' })
  })

  it('refuse a German gender in French, naming the Sentence and the note, and save nothing', async () => {
    const error = await expectCode(runAction(store, 'update_sentence', { sentence: 's-fr', ...french(words({ gender: 'die' })) }), 'invalid_input')
    expect(error.message).toBe('Sentence 1 ("Je mange la pomme."): note 4 (pomme): French nouns use nounGender (m or f), not gender. Write the article in baseForm: la pomme.')
    expect((await store.get<Sentence>('sentences', 's-fr'))!.german).toBe('Je mange une pomme.')
  })

  it('cover a French negation and est-ce que with alsoTap', async () => {
    const neg: NewSentence = {
      text: "Est-ce que tu n'aimes pas ça ?",
      translation: "Don't you like that?",
      grammar: [{ rule: 'A rule.', why: 'Why.' }],
      words: [note('Est-ce', { alsoTap: ['que'] }), note('tu'), note("n'", { baseForm: 'ne … pas', alsoTap: ['pas'] }), note('aimes'), note('ça')],
    }
    await runAction(store, 'update_sentence', { sentence: 's-fr', ...neg })
    expect((await store.get<Sentence>('sentences', 's-fr'))!.german).toBe(neg.text)
  })
})
