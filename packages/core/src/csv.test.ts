import { describe, expect, it } from 'vitest'
import { csvColumns, csvTemplate, parseCardsCsv } from './csv'

describe('parseCardsCsv', () => {
  it('reads German files made for today’s app as before', () => {
    const csv =
      'english,german,gender,plural,example_de,example_en,tags,deck,emoji\n' +
      'dog,Hund,der,die Hunde,Der Hund spielt.,The dog plays.,"Animals, A1",German A1,🐕\n' +
      'cat,die Katze,,die Katzen,,,Animals,Tiere,\n' +
      'to go,gehen,,,,,,,\n'
    const preview = parseCardsCsv(csv, 'de')
    expect(preview.skipped).toEqual([])
    expect(preview.rows[0]).toMatchObject({ english: 'dog', german: 'Hund', gender: 'der', plural: 'die Hunde', exampleDe: 'Der Hund spielt.', exampleEn: 'The dog plays.', tags: ['Animals', 'A1'], deck: 'German A1', emoji: '🐕' })
    expect(preview.rows[1]).toMatchObject({ german: 'Katze', gender: 'die', partOfSpeech: 'noun' })
    expect(preview.rows[2]).toMatchObject({ german: 'gehen', english: 'to go' })
    expect(preview.deckNames).toEqual(['German A1', 'Tiere'])
    // The old short forms and `example`, `translation` and `article` too.
    expect(parseCardsCsv('en,de,article,example,translation\ndog,Hund,der,Der Hund.,The dog.\n', 'de').rows[0]).toMatchObject({ english: 'dog', german: 'Hund', gender: 'der', exampleDe: 'Der Hund.', exampleEn: 'The dog.' })
    // A gender column wins over the article, which is dropped from the word.
    expect(parseCardsCsv('english,german,gender\nbutter,der Butter,die\n', 'de').rows[0]).toMatchObject({ german: 'Butter', gender: 'die' })
  })

  it('reads the neutral columns in every language', () => {
    const csv = 'text,meaning,example,example_meaning\n'
    expect(parseCardsCsv(csv + 'Hund,dog,Der Hund.,The dog.\n', 'de').rows[0]).toMatchObject({ german: 'Hund', english: 'dog', exampleDe: 'Der Hund.', exampleEn: 'The dog.' })
    expect(parseCardsCsv(csv + 'le chien,dog,Le chien.,The dog.\n', 'fr').rows[0]).toMatchObject({ german: 'le chien', english: 'dog', nounGender: 'm', partOfSpeech: 'noun', exampleDe: 'Le chien.', exampleEn: 'The dog.' })
    expect(parseCardsCsv(csv + 'dog,كلب,The dog.,الكلب.\n', 'en').rows[0]).toMatchObject({ german: 'dog', english: 'كلب', exampleDe: 'The dog.', exampleEn: 'الكلب.' })
  })

  it('reads the language names and their short forms', () => {
    expect(parseCardsCsv('french,english,example_fr,example_en\nla pomme,apple,Une pomme.,An apple.\n', 'fr').rows[0]).toMatchObject({ german: 'la pomme', english: 'apple', nounGender: 'f', exampleDe: 'Une pomme.', exampleEn: 'An apple.' })
    expect(parseCardsCsv('fr,en\nla pomme,apple\n', 'fr').rows[0]).toMatchObject({ german: 'la pomme', english: 'apple' })
    expect(parseCardsCsv('english,arabic,example_en,example_ar\ndog,كلب,The dog.,الكلب.\n', 'en').rows[0]).toMatchObject({ german: 'dog', english: 'كلب', exampleDe: 'The dog.', exampleEn: 'الكلب.' })
    expect(parseCardsCsv('en,ar\ndog,كلب\n', 'en').rows[0]).toMatchObject({ german: 'dog', english: 'كلب' })
    // Arabic meanings are stored with "; ".
    expect(parseCardsCsv('english,arabic\ntrip,رحلة؛ سفر\n', 'en').rows[0]).toMatchObject({ english: 'رحلة; سفر' })
  })

  it('imports nothing from a file for another language, and says which one to switch to', () => {
    const french = parseCardsCsv('french,english\nle chien,dog\n', 'de')
    expect(french.rows).toEqual([])
    expect(french.otherLanguage).toEqual({ code: 'fr', message: 'This file has French cards. Switch to French to import it.' })
    expect(parseCardsCsv('english,arabic\ndog,كلب\n', 'fr').otherLanguage?.code).toBe('en')
    expect(parseCardsCsv('example_ar,text,meaning\nالكلب.,dog,كلب\n', 'de').otherLanguage?.code).toBe('en')
    expect(parseCardsCsv('english,german\ndog,Hund\n', 'en').otherLanguage?.code).toBe('de')
    expect(parseCardsCsv('english,german\ndog,Hund\n', 'de').otherLanguage).toBeUndefined()
  })

  it('reads kind, feminine and future, and a French gender as nounGender', () => {
    const csv = 'french,english,kind,gender,feminine,future,present\n' +
      'beau,beautiful,adjective,,belle,,\n' +
      'aller,to go,verb,,,"irai, iras, ira, irons, irez, iront","vais, vas, va, allons, allez, vont"\n' +
      "l'école,school,noun,f,,,\n" +
      'le chien,dog,,le,,,\n' +
      'la pomme,apple,,f,,,\n'
    const { rows, skipped } = parseCardsCsv(csv, 'fr')
    expect(skipped).toEqual([])
    expect(rows[0]).toMatchObject({ german: 'beau', partOfSpeech: 'adjective', feminine: 'belle' })
    expect(rows[1]).toMatchObject({ partOfSpeech: 'verb', conjugation: { present: 'vais, vas, va, allons, allez, vont', future: 'irai, iras, ira, irons, irez, iront' } })
    expect(rows[2]).toMatchObject({ german: "l'école", nounGender: 'f', partOfSpeech: 'noun' })
    expect(rows[3]).toMatchObject({ nounGender: 'm' })
    expect(rows[3].gender).toBeUndefined()
    expect(rows[4]).toMatchObject({ nounGender: 'f' })
  })

  it('drops the, a, an and to as the editor does', () => {
    const csv = 'english,arabic,kind\nthe dog,كلب,noun\nan apple,تفاحة,noun\nto go,ذهب,verb\nthe end,النهاية,\n'
    expect(parseCardsCsv(csv, 'en').rows.map((r) => r.german)).toEqual(['dog', 'apple', 'go', 'the end'])
  })

  it('skips a row that does not fit, with its line and the reason', () => {
    const french = parseCardsCsv('french,english,gender\nchien,dog,m\nle chien,dog,f\nla pomme,apple,der\nle pain,bread,\n', 'fr')
    expect(french.rows.map((r) => r.german)).toEqual(['le pain'])
    expect(french.skipped).toEqual([
      { line: 2, reason: 'Write the article in the word: la pomme, l’école.' },
      { line: 3, reason: '“le chien” is masculine: its nounGender is m.' },
      { line: 4, reason: '“der” is not a French gender: write m, f, le or la.' },
    ])
    const english = parseCardsCsv('english,arabic,gender\ndog,dog,\ncat,قطة,der\nfish,سمكة,\n', 'en')
    expect(english.rows.map((r) => r.german)).toEqual(['fish'])
    expect(english.skipped).toEqual([
      { line: 2, reason: 'English material has its meaning in Arabic.' },
      { line: 3, reason: 'English nouns have no gender: leave it out, and write the word without an article, like dog.' },
    ])
    const german = parseCardsCsv('german,english,gender,feminine\nHund,كلب,,\nKatze,cat,le,\nschön,beautiful,,schöne\nHaus,house,,\n', 'de')
    expect(german.rows.map((r) => r.german)).toEqual(['Haus'])
    expect(german.skipped.map((s) => s.line)).toEqual([2, 3, 4])
    expect(german.skipped[0].reason).toBe('German material has its meaning in English, with no Arabic letters.')
    expect(german.skipped[1].reason).toBe('German nouns take gender der, die or das.')
    // A row with no word or meaning.
    expect(parseCardsCsv('french,english\n,dog\n', 'fr').skipped).toEqual([{ line: 2, reason: 'French and English are required' }])
  })
})

describe('the CSV template', () => {
  it('follows the Learning language', () => {
    expect(csvColumns('de').slice(0, 2)).toEqual(['german', 'english'])
    expect(csvColumns('fr').slice(0, 2)).toEqual(['french', 'english'])
    expect(csvColumns('en').slice(0, 2)).toEqual(['english', 'arabic'])
    for (const code of ['de', 'fr', 'en'] as const) {
      const preview = parseCardsCsv(csvTemplate(code), code)
      expect(preview.skipped).toEqual([])
      expect(preview.otherLanguage).toBeUndefined()
      expect(preview.rows).toHaveLength(1)
    }
    expect(parseCardsCsv(csvTemplate('fr'), 'fr').rows[0]).toMatchObject({ german: 'le chien', nounGender: 'm', deck: 'French A1' })
  })
})
