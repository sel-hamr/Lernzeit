/*
 * The gender of a noun by its ending (the Genders page): the rules, which of your nouns each one fits,
 * and the rounds that practise them. The card is always right: a noun whose gender is not what its
 * ending says is an exception, and the rule never changes the answer.
 */
import { drillQuestions, orderByNeed, shuffle, spokenAnswer, type DrillQuestion } from './drills'
import type { LanguageCode } from './languages'
import type { Card, DrillStat, Gender } from './types'
import { cardTitle, isPluralOnly } from './wordCards'

/** What a gender question is answered with. */
export type Article = Gender | 'le' | 'la'

export interface GenderRule {
  language: LanguageCode
  /** Without its dash: "ung". */
  ending: string
  gender: Article
  /** `strong` is right almost always, `tendency` usually. */
  strength: 'strong' | 'tendency'
  /** Words, also as the last part of a compound, that end in these letters without having the ending: Baum is no -um. */
  not?: string[]
}

const rule = (language: LanguageCode, ending: string, gender: Article, strength: GenderRule['strength'], not?: string[]): GenderRule => ({ language, ending, gender, strength, not })

/**
 * The longest ending that fits a noun wins. After each rule: how many of the Starter's nouns it is right
 * for, of those it covers, counted on 2026-12-26 (401 German and 279 French nouns). Where the Starter has
 * few, known grammar decides. Left out because they are right too seldom: German -el (der 8 of 17) and -en
 * (der 10 of 19), French -on (le 11 of 18).
 */
export const GENDER_RULES: readonly GenderRule[] = [
  rule('de', 'ung', 'die', 'strong', ['sprung', 'schwung']), // 11 of 11
  rule('de', 'heit', 'die', 'strong'), // 1 of 1
  rule('de', 'keit', 'die', 'strong'), // 1 of 1
  rule('de', 'schaft', 'die', 'strong'), // 1 of 1
  rule('de', 'tät', 'die', 'strong'), // 1 of 1
  rule('de', 'ion', 'die', 'strong', ['stadion', 'spion', 'champion', 'skorpion']), // none
  rule('de', 'ei', 'die', 'strong', ['brei', 'schrei', 'blei', 'papagei']), // 2 of 2
  rule('de', 'chen', 'das', 'strong', ['kuchen', 'knochen', 'rachen', 'drachen']), // 3 of 3
  rule('de', 'lein', 'das', 'strong'), // none
  rule('de', 'ling', 'der', 'strong'), // 1 of 1
  rule('de', 'ismus', 'der', 'strong'), // none
  rule('de', 'ie', 'die', 'tendency', ['knie']), // 2 of 2
  rule('de', 'in', 'die', 'tendency', ['ein']), // 10 of 12: der Termin, der Cousin
  // Family words and other people take the gender of the person, so they say nothing about -e or -er.
  rule('de', 'e', 'die', 'tendency', ['ee', 'tante', 'nichte', 'neffe', 'junge', 'kollege', 'verwandte']), // 60 of 69
  rule('de', 'er', 'der', 'tendency', ['ier', 'eer', 'mutter', 'tochter', 'schwester']), // 22 of 33: das for many, such as Zimmer and Wasser
  rule('de', 'um', 'das', 'tendency', ['baum', 'raum', 'traum']), // 2 of 2
  rule('de', 'ment', 'das', 'tendency'), // 1 of 1
  rule('de', 'o', 'das', 'tendency', ['oo']), // 5 of 6: der Euro

  rule('fr', 'tion', 'la', 'strong'), // 1 of 1
  rule('fr', 'sion', 'la', 'strong'), // 2 of 2
  rule('fr', 'ette', 'la', 'strong'), // 3 of 3
  rule('fr', 'ance', 'la', 'strong'), // none
  rule('fr', 'ence', 'la', 'strong'), // none
  rule('fr', 'ise', 'la', 'strong'), // 6 of 6
  rule('fr', 'isme', 'le', 'strong'), // none
  rule('fr', 'ment', 'le', 'strong'), // 3 of 3
  rule('fr', 'eau', 'le', 'strong'), // 8 of 8
  rule('fr', 'oir', 'le', 'strong'), // 2 of 2
  rule('fr', 'ier', 'le', 'strong'), // 3 of 3
  rule('fr', 'et', 'le', 'strong'), // 2 of 2
  rule('fr', 'al', 'le', 'strong'), // 4 of 4
  rule('fr', 'age', 'le', 'tendency'), // 7 of 8: la plage
  rule('fr', 'té', 'la', 'tendency'), // 3 of 4: l'été
  rule('fr', 'ure', 'la', 'tendency', ['eure']), // 3 of 3
  rule('fr', 'ée', 'la', 'tendency'), // 4 of 5: le musée
  rule('fr', 'ie', 'la', 'tendency'), // 7 of 7
  rule('fr', 'ine', 'la', 'tendency'), // 5 of 5
  rule('fr', 'ille', 'la', 'tendency'), // 6 of 6
  rule('fr', 'in', 'le', 'tendency'), // 11 of 13: la main, la fin
  rule('fr', 'é', 'le', 'tendency'), // 6 of 7: la clé
  // The same people in French.
  rule('fr', 'e', 'la', 'tendency', ['père', 'frère', 'homme', 'oncle', 'mère', 'femme', 'tante', 'collègue']), // 60 of 76
]

/** The rule for a noun written without its article. The ending alone, such as "eau", is no word with that ending. */
export function endingRule(word: string, language: LanguageCode): GenderRule | undefined {
  const lower = word.normalize('NFC').toLowerCase()
  let best: GenderRule | undefined
  for (const r of GENDER_RULES) {
    if (r.language !== language || lower.length <= r.ending.length || !lower.endsWith(r.ending)) continue
    if (r.not?.some((n) => lower.endsWith(n))) continue
    if (!best || r.ending.length > best.ending.length) best = r
  }
  return best
}

/** One of your nouns, as the Genders page asks it. */
export interface GenderNoun {
  card: Card
  question: Extract<DrillQuestion, { kind: 'gender' }>
  /** Without its article: "Wohnung", "école". */
  word: string
  article: Article
  /** What its ending says; none when no rule fits. */
  rule?: GenderRule
  /** Whether its ending says one gender and the card has another. */
  exception: boolean
}

/** A plural: "les parents", or "Geschwister", die only because it is one. Asking its gender would teach the plural article. */
function isPlural(card: Card, language: LanguageCode): boolean {
  if (language === 'fr') return /^les\s/i.test(card.german)
  return isPluralOnly(card, language) || (card.gender === 'die' && card.plural?.trim() === `die ${card.german}`)
}

/** Your nouns with a gender. Plurals and nouns of several words ("pomme de terre", "après-midi") are left out. */
export function genderNouns(cards: Card[], language: LanguageCode): GenderNoun[] {
  return cards.flatMap((card) => {
    const question = drillQuestions(card, 'gender', undefined, language)[0]
    const { word } = cardTitle(card, language)
    if (question?.kind !== 'gender' || isPlural(card, language) || !/^[\p{L}\p{M}]+$/u.test(word)) return []
    const article = spokenAnswer(question, language) as Article
    const fits = endingRule(word, language)
    return [{ card, question, word, article, rule: fits, exception: !!fits && fits.gender !== article }]
  })
}

/** A rule with the nouns that follow it and the ones that do not. */
export interface RuleNouns {
  rule: GenderRule
  follow: GenderNoun[]
  exceptions: GenderNoun[]
}

/** A rule that fewer of your nouns follow cannot be practised by itself. */
export const MIN_RULE_NOUNS = 3

/** The rules you can practise by themselves, the one with the most nouns first. */
export function practisableRules(nouns: GenderNoun[]): RuleNouns[] {
  const groups = new Map<GenderRule, RuleNouns>()
  for (const noun of nouns) {
    if (!noun.rule) continue
    const group = groups.get(noun.rule) ?? { rule: noun.rule, follow: [], exceptions: [] }
    group[noun.exception ? 'exceptions' : 'follow'].push(noun)
    groups.set(noun.rule, group)
  }
  return [...groups.values()].filter((g) => g.follow.length >= MIN_RULE_NOUNS).sort((a, b) => b.follow.length - a.follow.length)
}

/** Answered before, and right since the last mistakes. */
export function isKnown(stat: DrillStat | undefined): boolean {
  return !!stat && stat.right > 0 && stat.score === 0
}

export const GENDER_ROUND_SIZE = 12
/** How many nouns of a round break a rule or have none, so an answer is never sure. */
const OTHERS = 4
/** At most this many nouns of one rule in a mixed round, while other rules have some left. */
const PER_RULE = 2

export interface GenderItem {
  noun: GenderNoun
  /** Never asked before this round. */
  isNew: boolean
  attempt: number
}

/**
 * The nouns of a round, about two thirds following a rule: `only`, or in a mixed round as many
 * different ones as there are. The rest are exceptions and nouns with no rule. For one rule those have
 * another gender than it says, so its article is never right every time. Nouns you miss come first.
 */
export function buildGenderRound(nouns: GenderNoun[], stats: Map<string, DrillStat>, only?: GenderRule, random: () => number = Math.random): GenderItem[] {
  const byNeed = (list: GenderNoun[]) => orderByNeed(list, (n) => stats.get(n.card.id), random)
  const follow = byNeed(nouns.filter((n) => n.rule && !n.exception && (!only || n.rule === only)))
  const exceptions = byNeed(nouns.filter((n) => n.exception && (!only || n.rule === only)))
  const noRule = byNeed(nouns.filter((n) => !n.rule && n.article !== only?.gender))

  // In a mixed round half of the others are exceptions; for one rule its own exceptions matter most.
  const first = exceptions.slice(0, only ? OTHERS : OTHERS / 2)
  const others = [...first, ...noRule, ...exceptions.slice(first.length)].slice(0, OTHERS)

  const taken = new Map<GenderRule, number>()
  const spread: GenderNoun[] = []
  const rest: GenderNoun[] = []
  for (const noun of follow) {
    const n = taken.get(noun.rule!) ?? 0
    taken.set(noun.rule!, n + 1)
    ;(only || n < PER_RULE ? spread : rest).push(noun)
  }
  const following = [...spread, ...rest].slice(0, GENDER_ROUND_SIZE - others.length)
  return shuffle([...following, ...others], random).map((noun) => ({ noun, isNew: !stats.has(noun.card.id), attempt: 0 }))
}

/** A noun of a round with its first answer. */
export interface GenderAnswer {
  noun: GenderNoun
  isNew: boolean
  correct: boolean
}

export interface GenderScore {
  right: number
  total: number
  /** New nouns that follow their rule: how far the rule helps with words you have not practised. */
  newRight: number
  newTotal: number
}

export function genderScore(answers: GenderAnswer[]): GenderScore {
  const fresh = answers.filter((a) => a.isNew && a.noun.rule && !a.noun.exception)
  const right = (list: GenderAnswer[]) => list.filter((a) => a.correct).length
  return { right: right(answers), total: answers.length, newRight: right(fresh), newTotal: fresh.length }
}

/**
 * The rule to practise next: the one missed most in this round, or else the one with the most missed
 * nouns so far, then the one with the most nouns not known yet. None when every noun is known.
 */
export function nextRule(rules: RuleNouns[], answers: GenderAnswer[], stats: Map<string, DrillStat>): GenderRule | undefined {
  const need = (group: RuleNouns) => {
    const all = [...group.follow, ...group.exceptions]
    return [
      answers.filter((a) => !a.correct && a.noun.rule === group.rule).length,
      all.reduce((sum, n) => sum + (stats.get(n.card.id)?.score ?? 0), 0),
      all.filter((n) => !isKnown(stats.get(n.card.id))).length,
    ]
  }
  const ranked = rules
    .map((group) => ({ rule: group.rule, need: need(group) }))
    .filter((r) => r.need.some((n) => n > 0))
    .sort((a, b) => b.need[0] - a.need[0] || b.need[1] - a.need[1] || b.need[2] - a.need[2])
  return ranked[0]?.rule
}
