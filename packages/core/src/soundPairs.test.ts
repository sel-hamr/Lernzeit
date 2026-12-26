import { describe, expect, it } from 'vitest'
import { hasArabic } from './meaning'
import {
  addSoundAnswer,
  buildSoundRound,
  contrastsOf,
  nextVoice,
  ROUND_TRIALS,
  SOUND_CONTRASTS,
  soundShare,
  soundVoices,
  suggestContrast,
  TRAINING_TRIALS,
  type SoundResult,
  type SoundVoice,
} from './soundPairs'

/** A repeatable random, so a failure can be looked at again. */
function seeded(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/** Whether `a` becomes `b` when one `from` in it, wherever it is, is said as `to`. */
function differsBy(a: string, b: string, from: string, to: string): boolean {
  for (let at = a.indexOf(from); at >= 0; at = a.indexOf(from, at + 1)) if (a.slice(0, at) + to + a.slice(at + from.length) === b) return true
  return false
}

describe('the word pairs', () => {
  const all = SOUND_CONTRASTS.flatMap((c) => [...c.training, ...c.heldOut].map((p) => ({ contrast: c, pair: p, name: `${c.id}: ${p[0].text}/${p[1].text}` })))

  it('has contrasts in every Learning language, each with an id of its own', () => {
    for (const code of ['de', 'fr', 'en'] as const) expect(contrastsOf(code).length).toBeGreaterThanOrEqual(3)
    expect(new Set(SOUND_CONTRASTS.map((c) => c.id)).size).toBe(SOUND_CONTRASTS.length)
  })

  it('differ in exactly the one sound of their contrast', () => {
    for (const { contrast, pair, name } of all) expect(contrast.sounds.some(([x, y]) => differsBy(pair[0].ipa, pair[1].ipa, x, y)), name).toBe(true)
  })

  it('are spelled differently, so the answer can be told on screen', () => {
    for (const { pair, name } of all) expect(pair[0].text.toLowerCase(), name).not.toBe(pair[1].text.toLowerCase())
  })

  it('have a meaning for each word, in Arabic for English', () => {
    for (const { contrast, pair, name } of all) for (const w of pair) expect(contrast.language === 'en' ? hasArabic(w.meaning) : /[a-z]/.test(w.meaning), name).toBe(true)
  })

  it('keep held-out words out of the training of their contrast', () => {
    for (const c of SOUND_CONTRASTS) {
      const trained = new Set(c.training.flat().map((w) => w.text))
      expect(c.training.length).toBeGreaterThanOrEqual(6)
      expect(c.heldOut.length).toBeGreaterThanOrEqual(2)
      for (const w of c.heldOut.flat()) expect(trained.has(w.text), w.text).toBe(false)
    }
  })
})

describe('a round', () => {
  const rounds = SOUND_CONTRASTS.flatMap((contrast) => [1, 2, 3, 4, 5].map((seed) => ({ contrast, trials: buildSoundRound(contrast, new Set(), seeded(seed)) })))

  it('trains first and asks only held-out pairs at the end', () => {
    for (const { contrast, trials } of rounds) {
      expect(trials).toHaveLength(ROUND_TRIALS)
      trials.forEach((t, i) => {
        expect(t.heldOut).toBe(i >= TRAINING_TRIALS)
        expect((t.heldOut ? contrast.heldOut : contrast.training).includes(t.pair)).toBe(true)
      })
    }
  })

  it('makes each side the answer equally often, in both parts', () => {
    for (const { trials } of rounds) {
      for (const heldOut of [true, false]) {
        const part = trials.filter((t) => t.heldOut === heldOut)
        expect(part.filter((t) => t.answer === 0)).toHaveLength(part.length / 2)
      }
    }
  })

  it('never asks the same pair twice running', () => {
    for (const { trials } of rounds) for (let i = 1; i < trials.length; i++) expect(trials[i].pair).not.toBe(trials[i - 1].pair)
  })

  it('starts with pairs whose two words the User has cards for', () => {
    const contrast = SOUND_CONTRASTS.find((c) => c.id === 'de-u-ue')!
    for (const seed of [1, 2, 3, 4]) {
      const trials = buildSoundRound(contrast, new Set(['drucken', 'drücken', 'Bruder']), seeded(seed))
      expect(trials[0].pair[0].text).toBe('drucken')
    }
  })
})

describe('the voices of a round', () => {
  const voice = (id: string, lang: string, local = true): SoundVoice => ({ id, name: id, lang, local })

  it('never uses a voice of another language', () => {
    expect(soundVoices([voice('Katja', 'de-DE'), voice('Denise', 'fr-FR')], 'en', true)).toEqual([])
  })

  it('leaves out accents that may say a pair alike, unless there is no other', () => {
    const indian = voice('Neerja', 'en-IN')
    expect(soundVoices([indian, voice('Aria', 'en_US')], 'en', true).map((v) => v.id)).toEqual(['Aria'])
    expect(soundVoices([indian], 'en', true)).toEqual([indian])
  })

  it('leaves out joke voices', () => {
    expect(soundVoices([voice('Bad News', 'en-US'), voice('Flo (German (Germany))', 'de-DE'), voice('Samantha', 'en-US'), voice('Florian', 'de-DE')], 'en', true).map((v) => v.id)).toEqual(['Samantha'])
    expect(soundVoices([voice('Flo (German (Germany))', 'de-DE'), voice('Florian', 'de-DE')], 'de', true).map((v) => v.id)).toEqual(['Florian'])
  })

  it('uses only voices on the device while offline', () => {
    const voices = [voice('Remote', 'fr-FR', false), voice('Hortense', 'fr-FR')]
    expect(soundVoices(voices, 'fr', false).map((v) => v.id)).toEqual(['Hortense'])
    expect(soundVoices(voices, 'fr', true)).toHaveLength(2)
  })

  it('changes the voice each question when there are several, and works with one', () => {
    const voices = ['a', 'b', 'c'].map((id) => voice(id, 'de-DE'))
    const random = seeded(7)
    let last: string | undefined
    for (let i = 0; i < 50; i++) {
      const next = nextVoice(voices, last, new Set(), random)!
      expect(next.id).not.toBe(last)
      last = next.id
    }
    expect(nextVoice([voices[0]], 'a', new Set(['a']))?.id).toBe('a')
    expect(nextVoice([], undefined, new Set())).toBeUndefined()
  })

  it('stops using a voice in which two words sounded the same, while there is another', () => {
    const voices = ['a', 'b'].map((id) => voice(id, 'de-DE'))
    for (let i = 0; i < 10; i++) expect(nextVoice(voices, 'b', new Set(['a']))?.id).toBe('b')
  })
})

describe('results', () => {
  const result = (right: number, total: number, lastAt = 1): SoundResult => ({ right, total, newRight: 0, newTotal: 0, lastAt })

  it('counts new words apart from trained ones', () => {
    const first = addSoundAnswer(undefined, { heldOut: false, correct: true }, 5)
    expect(first).toEqual({ right: 1, total: 1, newRight: 0, newTotal: 0, lastAt: 5 })
    expect(addSoundAnswer(first, { heldOut: true, correct: false }, 9)).toEqual({ right: 1, total: 1, newRight: 0, newTotal: 1, lastAt: 9 })
  })

  it('has no share before the first answer', () => {
    expect(soundShare(undefined)).toBeUndefined()
    expect(soundShare({ right: 2, total: 3, newRight: 1, newTotal: 1, lastAt: 1 })).toBe(0.75)
  })

  it('suggests the weakest contrast, then one never tried', () => {
    const [a, b, c] = contrastsOf('de')
    expect(suggestContrast([a, b, c], {})).toBe(a)
    expect(suggestContrast([a, b, c], { [a.id]: result(6, 10), [b.id]: result(5, 10) })).toBe(b)
    expect(suggestContrast([a, b, c], { [a.id]: result(9, 10), [b.id]: result(10, 10) })).toBe(c)
    expect(suggestContrast([a, b, c], { [a.id]: result(10, 10), [b.id]: result(9, 10), [c.id]: result(10, 10) })).toBe(b)
    expect(suggestContrast([], {})).toBeUndefined()
  })
})
