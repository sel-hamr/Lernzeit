import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildGenderRound, endingRule, GENDER_ROUND_SIZE, genderNouns, genderScore, isKnown, nextRule, practisableRules, type GenderNoun, type GenderRule } from './genderRules'
import type { LanguageCode } from './languages'
import type { Card, DrillStat, Gender } from './types'

let n = 0
const card = (fields: Partial<Card>): Card => ({ id: `c${++n}`, deckId: 'd', type: 'word', english: '', german: '', partOfSpeech: 'noun', tags: [], createdAt: n, updatedAt: n, ...fields })
const de = (gender: Gender, ...words: string[]) => genderNouns(words.map((german) => card({ german, gender })), 'de')
const fr = (...words: [string, 'm' | 'f'][]) => genderNouns(words.map(([german, nounGender]) => card({ german, nounGender })), 'fr')
const stat = (noun: GenderNoun, score: number, right = 1): [string, DrillStat] => [noun.card.id, { id: `${noun.card.id}:gender`, cardId: noun.card.id, drill: 'gender', right, wrong: 0, score, lastAt: 1 }]
const ending = (word: string, language: LanguageCode = 'de') => endingRule(word, language)?.ending
const random = () => 0.5

const UNG = ['Wohnung', 'Zeitung', 'Rechnung', 'Kleidung', 'Prüfung', 'Beziehung', 'Übung', 'Lösung', 'Meinung', 'Ordnung']

describe('endingRule', () => {
  it('takes the longest ending', () => {
    expect(ending('Familie')).toBe('ie')
    expect(ending('Schule')).toBe('e')
    expect(ending('télévision', 'fr')).toBe('sion')
    expect(ending('santé', 'fr')).toBe('té')
    expect(ending('café', 'fr')).toBe('é')
    expect(ending('message', 'fr')).toBe('age')
  })

  it('leaves out words that only look like it, compounds too', () => {
    for (const word of ['Baum', 'Stammbaum', 'Traum', 'Sprung', 'Schwung', 'Wein', 'Bier', 'Tee', 'Schwiegermutter', 'Kuchen']) expect(ending(word), word).toBeUndefined()
    expect(ending('heure', 'fr')).toBe('e')
    expect(ending('grandpère', 'fr')).toBeUndefined()
  })

  it('needs letters before the ending, and has nothing for English', () => {
    expect(ending('Ei')).toBeUndefined()
    expect(ending('eau', 'fr')).toBeUndefined()
    expect(ending('nation', 'en')).toBeUndefined()
  })
})

describe('genderNouns', () => {
  it('takes the card as the truth: plage is an exception', () => {
    const [plage, village] = fr(['la plage', 'f'], ['le village', 'm'])
    expect(plage).toMatchObject({ word: 'plage', article: 'la', exception: true, rule: { ending: 'age', gender: 'le' } })
    expect(village.exception).toBe(false)
  })

  it('reads a noun without its article', () => {
    expect(fr(["l'école", 'f'])[0]).toMatchObject({ word: 'école', article: 'la', rule: { ending: 'e' } })
  })

  it('skips nouns of several words, plurals and cards with no gender', () => {
    expect(fr(['la pomme de terre', 'f'], ["l'après-midi", 'm'], ['les parents', 'm'])).toEqual([])
    expect(genderNouns([card({ german: "l'élève" })], 'fr')).toEqual([])
    expect(genderNouns([card({ german: 'Leute', plural: 'die Leute' }), card({ german: 'Geschwister', gender: 'die', plural: 'die Geschwister' })], 'de')).toEqual([])
    expect(genderNouns([card({ german: 'dog' })], 'en')).toEqual([])
  })
})

describe('practisableRules', () => {
  it('needs three nouns that follow the rule', () => {
    const groups = practisableRules([...de('die', 'Wohnung', 'Zeitung', 'Übung', 'Lampe', 'Schule'), ...de('der', 'Käse', 'Name')])
    expect(groups.map((g) => g.rule.ending)).toEqual(['ung'])
  })
})

describe('buildGenderRound', () => {
  const mix = [...de('die', ...UNG), ...de('der', 'Käse', 'Name', 'Löwe', 'Neffe', 'Hund', 'Tisch'), ...de('das', 'Auge', 'Ende', 'Haus', 'Kind')]

  it('has eight nouns that follow a rule and four that do not', () => {
    const round = buildGenderRound(mix, new Map(), undefined, random)
    expect(round).toHaveLength(GENDER_ROUND_SIZE)
    expect(round.filter(({ noun }) => noun.rule && !noun.exception)).toHaveLength(8)
    expect(round.filter(({ noun }) => noun.exception)).toHaveLength(2)
    expect(new Set(round.map((i) => i.noun.card.id)).size).toBe(GENDER_ROUND_SIZE)
  })

  it('fills up with nouns that have no rule when there are too few exceptions', () => {
    const round = buildGenderRound(mix, new Map(), endingRule('Wohnung', 'de'), random)
    const others = round.filter(({ noun }) => noun.rule?.ending !== 'ung')
    expect(others).toHaveLength(4)
    expect(others.every(({ noun }) => !noun.rule && noun.article !== 'die')).toBe(true)
  })

  it('fills up with nouns that follow a rule when there is nothing else', () => {
    expect(buildGenderRound(de('die', ...UNG), new Map(), undefined, random)).toHaveLength(UNG.length)
  })

  it('takes different rules in a mixed round', () => {
    const nouns = [...mix, ...de('die', 'Freundin', 'Lehrerin'), ...de('der', 'Computer', 'Teller'), ...de('das', 'Auto', 'Kino')]
    const endings = buildGenderRound(nouns, new Map(), undefined, random).flatMap(({ noun }) => (noun.exception ? [] : noun.rule?.ending ?? []))
    expect(endings.sort()).toEqual(['er', 'er', 'in', 'in', 'o', 'o', 'ung', 'ung'])
  })

  it('takes missed nouns first, and marks the ones never asked', () => {
    const nouns = de('die', ...UNG, 'Heizung', 'Hoffnung', 'Leistung', 'Richtung')
    const missed = nouns.at(-1)!
    const item = buildGenderRound(nouns, new Map([stat(missed, 2)]), undefined, random).find((i) => i.noun === missed)
    expect(item?.isNew).toBe(false)
  })
})

describe('the end of a round', () => {
  const ung = de('die', ...UNG)
  const er = de('der', 'Computer', 'Teller', 'Lehrer')
  const [wasser] = de('das', 'Wasser')
  const [hund] = de('der', 'Hund')
  const rules = practisableRules([...ung, ...er, wasser, hund])

  it('counts new nouns that follow a rule apart', () => {
    const answers = [
      { noun: ung[0], isNew: true, correct: true },
      { noun: ung[1], isNew: true, correct: false },
      { noun: ung[2], isNew: false, correct: true },
      { noun: wasser, isNew: true, correct: false },
      { noun: hund, isNew: true, correct: true },
    ]
    expect(genderScore(answers)).toEqual({ right: 3, total: 5, newRight: 1, newTotal: 2 })
  })

  it('names the rule missed most, its exceptions too', () => {
    expect(nextRule(rules, [{ noun: wasser, isNew: true, correct: false }], new Map())?.ending).toBe('er')
  })

  it('names the rule missed before when this round had no mistakes, then the one with most left', () => {
    expect(nextRule(rules, [], new Map([stat(er[0], 2)]))?.ending).toBe('er')
    expect(nextRule(rules, [], new Map())?.ending).toBe('ung')
  })

  it('names none once every noun is known', () => {
    const stats = new Map([...ung, ...er, wasser].map((noun) => stat(noun, 0)))
    expect(isKnown(stats.get(wasser.card.id))).toBe(true)
    expect(nextRule(rules, [], stats)).toBeUndefined()
  })
})

describe('the Starters', () => {
  /** For each rule, how many Starter nouns it is right for, of those it covers. */
  function counts(file: string, language: LanguageCode) {
    const { pack } = JSON.parse(readFileSync(fileURLToPath(new URL(`../../../public/starter/${file}.json`, import.meta.url)), 'utf8')) as { pack: { cards: Card[] } }
    const covered = new Map<GenderRule, { right: number; all: number }>()
    for (const { rule, exception } of genderNouns(pack.cards, language)) {
      if (!rule) continue
      const c = covered.get(rule) ?? { right: 0, all: 0 }
      covered.set(rule, { right: c.right + (exception ? 0 : 1), all: c.all + 1 })
    }
    return covered
  }

  // The counts themselves are beside the rules. A rule that covers fewer than five nouns says too little to test.
  it.each([['german', 'de'], ['french', 'fr']] as const)('is right as often as each rule says: %s', (file, language) => {
    const covered = counts(file, language)
    expect(covered.size).toBeGreaterThan(10)
    for (const [rule, { right, all }] of covered) {
      if (all >= 5) expect(right / all, `-${rule.ending} ${right}/${all}`).toBeGreaterThan(rule.strength === 'strong' ? 0.95 : 0.6)
    }
  })
})
