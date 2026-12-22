import { describe, expect, it } from 'vitest'
import type { Card } from './types'
import type { Knowledge } from './reader'
import { buildStoryPrompt, chooseDeckWords, chooseStoryWords, KNOWN_SAMPLE, PRACTICE_POOL, pickPromptWords, practiceCount, storyChoices, storyWordCount, themeLine } from './storyPrompt'

let order = 0
function card(german: string, extra: Partial<Card> = {}): Card {
  order++
  return { id: german, deckId: 'd', type: 'word', english: german, german, tags: [], createdAt: order, updatedAt: order, ...extra }
}

const range = (n: number, prefix: string) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)

describe('pickPromptWords', () => {
  const cards = [
    card('Hund', { gender: 'der' }),
    card('gehen'),
    card('der / die / das'),
    card('Guten Morgen!', { type: 'sentence' }),
    card('Katze', { gender: 'die' }),
    card('schön'),
  ]

  it('splits the words into learning, known and new, in deck order', () => {
    const knowledge: Record<string, Knowledge> = { gehen: 'known', Katze: 'learning' }
    expect(pickPromptWords(cards, (id) => knowledge[id], 'de')).toEqual({
      learning: ['die Katze'],
      known: ['gehen'],
      upcoming: ['der Hund', 'schön'],
      all: ['der Hund', 'gehen', 'die Katze', 'schön'],
    })
  })

  it('skips sentences and article lists', () => {
    expect(pickPromptWords(cards, () => undefined, 'de').upcoming).toEqual(['der Hund', 'gehen', 'die Katze', 'schön'])
  })
})

describe('pickPromptWords with several decks', () => {
  it('mixes the decks in turn in the list of every word', () => {
    const two = [card('fahren', { deckId: 'a' }), card('laufen', { deckId: 'a' }), card('bringen', { deckId: 'a' }), card('kochen', { deckId: 'b' }), card('essen', { deckId: 'b' })]
    expect(pickPromptWords(two, () => undefined, 'de').all).toEqual(['fahren', 'kochen', 'laufen', 'essen', 'bringen'])
  })
})

describe('chooseDeckWords', () => {
  const words = (n: number) => ({ learning: [], known: [], upcoming: range(n, 'W'), all: range(n, 'W') })

  it('puts every word of the picked decks in the story, however many', () => {
    const story = chooseDeckWords(words(120))
    expect(story.practice).toEqual(range(120, 'W'))
    expect(story.useAll).toBe(true)
    expect(story.known).toEqual([])
    expect(story.fresh).toEqual([])
  })

  it('asks Claude to use every word and makes the story long enough for them', () => {
    const prompt = buildStoryPrompt({ level: 'A1', length: 'short', theme: '', words: chooseDeckWords(words(30)) })
    expect(prompt).toContain('- The words of my decks, 30 in all: W0, W1')
    expect(prompt).toContain('Use every one of them at least once')
    expect(prompt).toContain('the story is not finished while one of these words is missing')
    expect(prompt).toContain('check that each one is in the story')
    expect(prompt).toContain('in which all of my words fit naturally')
    expect(prompt).toContain('- About 240 words, long enough for all my words, in as many paragraphs as it needs')
    expect(prompt).not.toContain('at least 6')
    expect(storyWordCount('A1', 'short', 30)).toBe(240)
    expect(storyWordCount('A1', 'long', 5)).toBe(170)
    expect([storyWordCount('A1', 'medium', 50), storyWordCount('A1', 'long', 50)]).toEqual([500, 600])
  })
})

describe('chooseStoryWords', () => {
  const big = { learning: range(100, 'L'), known: range(300, 'K'), upcoming: range(500, 'N'), all: [] }

  it('keeps a big library to a small pool, a sample of known words and the next few new words', () => {
    const words = chooseStoryWords(big, 'A1', 1)
    expect(words.practice).toHaveLength(PRACTICE_POOL)
    expect(words.practice.every((w) => w.startsWith('L'))).toBe(true)
    expect(words.known).toHaveLength(KNOWN_SAMPLE)
    expect(words.fresh).toEqual(['N0', 'N1', 'N2', 'N3', 'N4', 'N5'])
  })

  it('gives the same words for the same seed and a new mix for another', () => {
    expect(chooseStoryWords(big, 'A2', 7)).toEqual(chooseStoryWords(big, 'A2', 7))
    expect(chooseStoryWords(big, 'A2', 7).practice).not.toEqual(chooseStoryWords(big, 'A2', 8).practice)
  })

  it('fills the pool with the next new words while few are being learned', () => {
    const words = chooseStoryWords({ learning: ['die Katze'], known: [], upcoming: range(40, 'N'), all: [] }, 'A1', 3)
    expect(words.practice).toEqual(['die Katze', ...range(19, 'N')])
    expect(words.practiceNew).toBe(19)
    expect(words.fresh).toEqual(['N19', 'N20', 'N21', 'N22', 'N23', 'N24'])
  })

  it('says whether the practice words are being learned or come next in the deck', () => {
    const prompt = (learning: string[], upcoming: string[]) =>
      buildStoryPrompt({ level: 'A1', length: 'short', theme: '', words: chooseStoryWords({ learning, known: [], upcoming, all: [] }, 'A1', 1) })
    expect(prompt(['die Katze'], [])).toContain('Practice words, the ones I am learning now: die Katze.')
    expect(prompt([], ['der Hund'])).toContain('Practice words, the next ones in my deck: der Hund.')
    expect(prompt(['die Katze'], ['der Hund'])).toContain('Practice words, the ones I am learning now and the next ones in my deck: die Katze, der Hund.')
  })

  it('works with nothing at all', () => {
    expect(chooseStoryWords({ learning: [], known: [], upcoming: [], all: [] }, 'B1', 1)).toEqual({ practice: [], practiceNew: 0, known: [], fresh: [] })
  })
})

describe('buildStoryPrompt', () => {
  const words = { practice: range(20, 'P'), practiceNew: 0, known: ['der Kaffee', 'gut'], fresh: ['die Katze'] }

  it('asks for the topic, length and words, then to save the story in Lernzeit', () => {
    const prompt = buildStoryPrompt({ level: 'A1', length: 'short', theme: ' the zoo ', words })
    expect(prompt).toContain('I am learning German at level A1 (beginner).')
    expect(prompt).toContain('without asking me questions first')
    expect(prompt).toContain('- Topic: the zoo.')
    expect(prompt).toContain('- About 80 words, in 3 to 5 short paragraphs, with a short German title.')
    expect(prompt).toContain('Practice words, the ones I am learning now: P0, P1')
    expect(prompt).toContain('Use as many of them as you can, all of them if the story allows and at least 6.')
    expect(prompt).toContain('- Words I already know, use them freely: der Kaffee, gut.')
    expect(prompt).toContain('- You may bring in up to 3 of the next words in my deck: die Katze.')
    expect(prompt).toContain('Save the story with the Lernzeit create_story tool:\n- title: the German title\n- level: A1\n')
    expect(prompt).toContain('- translation: the English translation, with the same paragraphs\n- words: the teaching notes\n')
  })

  it('asks for a real story, not a textbook text', () => {
    const prompt = buildStoryPrompt({ level: 'A1', length: 'short', theme: '', words })
    expect(prompt).toContain('One main character with a name')
    expect(prompt).toContain('Never open with an introduction')
    expect(prompt).toContain('spooky, never gory')
    expect(prompt).toContain('retold in your own words')
    expect(prompt).toContain('leave out only the words that truly do not fit')
  })

  it('lets Claude pick a topic that fits the words when there is no theme', () => {
    expect(buildStoryPrompt({ level: 'A2', length: 'short', theme: '', words })).toContain('in which many of my practice words fit naturally')
    const none = buildStoryPrompt({ level: 'A2', length: 'short', theme: '', words: { practice: [], practiceNew: 0, known: [], fresh: [] } })
    expect(none).toContain('- Topic: your choice. Pick one specific, fresh situation, not a generic daily routine.')
    expect(none).not.toContain('MY WORDS')
  })

  it('asks Claude to use every practice word when the pool is small', () => {
    const prompt = buildStoryPrompt({ level: 'B1', length: 'short', theme: '', words: { practice: ['der Hund', 'gehen'], practiceNew: 0, known: [], fresh: [] } })
    expect(prompt).toContain('der Hund, gehen. Use all of them if you can')
    expect(prompt).not.toContain('at least')
  })

  it('asks for teaching notes in English, full ones on the practice words, and a short reply', () => {
    const prompt = buildStoryPrompt({ level: 'A1', length: 'short', theme: '', words })
    expect(prompt).toContain('Write a teaching note in English for every word I need help with, up to 150 notes')
    expect(prompt).toContain('Every practice word you used')
    expect(prompt).toContain('Skip names and words I surely know at this level.')
    expect(prompt).toContain('Do not repeat the story or the notes')
  })

  it('changes the length, grammar and number of practice words with the level', () => {
    const a1 = buildStoryPrompt({ level: 'A1', length: 'medium', theme: '', words })
    const b1 = buildStoryPrompt({ level: 'B1', length: 'medium', theme: '', words })
    const c1 = buildStoryPrompt({ level: 'C1', length: 'medium', theme: '', words })
    expect(a1).toContain('About 120 words')
    expect(a1).toContain('Present tense only.')
    expect(b1).toContain('About 250 words')
    expect(b1).toContain('Tell the story in Präteritum')
    expect(b1).toContain('at least 10.')
    expect(b1).toContain('up to 8 of the next words')
    expect(c1).toContain('About 550 words')
    expect(c1).toContain('Konjunktiv I')
    expect(c1).not.toContain('Present tense only.')
    expect([storyWordCount('A1', 'short'), storyWordCount('A2', 'long'), storyWordCount('C2', 'long')]).toEqual([80, 250, 1000])
    expect([practiceCount('A1'), practiceCount('B2')]).toEqual([6, 12])
  })

  it('stays short for a big library', () => {
    const big = chooseStoryWords({ learning: range(400, 'Lernwort'), known: range(800, 'Kennwort'), upcoming: range(900, 'Neuwort'), all: [] }, 'A1', 5)
    expect(buildStoryPrompt({ level: 'A1', length: 'short', theme: '', words: big }).length).toBeLessThan(5000)
  })
})

describe('themeLine', () => {
  it('puts a theme written over several lines on one line', () => {
    expect(themeLine('  a day\n\nat the   market.  ')).toBe('a day at the market')
    expect(themeLine(' \n ')).toBe('')
    const prompt = buildStoryPrompt({ level: 'A1', length: 'short', theme: 'Two friends\nat the lake.', words: { practice: [], practiceNew: 0, known: [], fresh: [] } })
    expect(prompt).toContain('- Topic: Two friends at the lake.\n')
  })
})

describe('storyChoices', () => {
  it('starts with the saved choices, else the highest installed level, else A1 and short', () => {
    expect(storyChoices({ level: 'B1', length: 'long' }, ['A1'])).toEqual({ level: 'B1', length: 'long' })
    expect(storyChoices(undefined, ['A1', 'A2'])).toEqual({ level: 'A2', length: 'short' })
    expect(storyChoices({ level: 'Z9', length: 'huge' }, [])).toEqual({ level: 'A1', length: 'short' })
    expect(storyChoices('junk', [])).toEqual({ level: 'A1', length: 'short' })
  })
})
