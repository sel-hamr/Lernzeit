/*
 * Sounds: telling apart two words that differ in one sound. The word pairs, which device voices may say
 * them, and what a round asks. A pair is here only when both words are common, each has one
 * pronunciation, and the standard accent in VOICE_ACCENTS keeps them apart.
 */
import { shuffle } from './drills'
import type { LanguageCode } from './languages'
import { voicesFor, type DeviceVoice } from './voices'

export interface PairWord {
  text: string
  /** Broad IPA in the standard accent, without slashes. */
  ipa: string
  /** In the Meaning language, "; " between meanings. */
  meaning: string
}

/** Two words that differ in one sound. The first word has the contrast's first sound. */
export type SoundPair = readonly [PairWord, PairWord]

export interface SoundContrast {
  id: string
  language: LanguageCode
  /** "u or ü" */
  title: string
  /** The two IPA sounds. A contrast of long and short vowels, or of ü as in "Tür" and "Mütter", has several. */
  sounds: readonly (readonly [string, string])[]
  training: readonly SoundPair[]
  /** Asked only at the end of a round, without feedback, to see whether the ear carries over to other words. */
  heldOut: readonly SoundPair[]
}

const pair = (a: string, ipaA: string, meaningA: string, b: string, ipaB: string, meaningB: string): SoundPair => [
  { text: a, ipa: ipaA, meaning: meaningA },
  { text: b, ipa: ipaB, meaning: meaningB },
]

/*
 * Left out on purpose:
 * - German ch/sch: only Kirche/Kirsche is a pair of common words, and some regions say both alike.
 * - German Tochter/Töchter and mochte/möchte: the ch changes too.
 * - English e/i before n or m (pen/pin), and i/ee before l (fill/feel): alike for many Americans.
 * - English live, read, use: two pronunciations. French pull: also said the English way. French casse/case
 *   and face/phase: the a varies too. French un/in: alike for many. French baiser: vulgar.
 */
export const SOUND_CONTRASTS: readonly SoundContrast[] = [
  {
    id: 'de-u-ue',
    language: 'de',
    title: 'u or ü',
    sounds: [['uː', 'yː'], ['ʊ', 'ʏ']],
    training: [
      pair('Bruder', 'ˈbʁuːdɐ', 'brother', 'Brüder', 'ˈbʁyːdɐ', 'brothers'),
      pair('Mutter', 'ˈmʊtɐ', 'mother', 'Mütter', 'ˈmʏtɐ', 'mothers'),
      pair('Tour', 'tuːɐ̯', 'tour; trip', 'Tür', 'tyːɐ̯', 'door'),
      pair('fuhren', 'ˈfuːʁən', 'drove; went', 'führen', 'ˈfyːʁən', 'to lead'),
      pair('drucken', 'ˈdʁʊkn̩', 'to print', 'drücken', 'ˈdʁʏkn̩', 'to press'),
      pair('musste', 'ˈmʊstə', 'had to', 'müsste', 'ˈmʏstə', 'would have to'),
    ],
    heldOut: [
      pair('wurde', 'ˈvʊʁdə', 'became', 'würde', 'ˈvʏʁdə', 'would'),
      pair('gute', 'ˈɡuːtə', 'good', 'Güte', 'ˈɡyːtə', 'kindness'),
    ],
  },
  {
    id: 'de-o-oe',
    language: 'de',
    title: 'o or ö',
    sounds: [['oː', 'øː'], ['ɔ', 'œ']],
    training: [
      pair('schon', 'ʃoːn', 'already', 'schön', 'ʃøːn', 'beautiful'),
      pair('Vogel', 'ˈfoːɡl̩', 'bird', 'Vögel', 'ˈføːɡl̩', 'birds'),
      pair('Ofen', 'ˈoːfn̩', 'oven', 'Öfen', 'ˈøːfn̩', 'ovens'),
      pair('konnte', 'ˈkɔntə', 'was able to', 'könnte', 'ˈkœntə', 'could; might'),
      pair('große', 'ˈɡʁoːsə', 'big', 'Größe', 'ˈɡʁøːsə', 'size'),
      pair('fordern', 'ˈfɔʁdɐn', 'to demand', 'fördern', 'ˈfœʁdɐn', 'to support'),
    ],
    heldOut: [
      pair('hohe', 'ˈhoːə', 'high', 'Höhe', 'ˈhøːə', 'height'),
      pair('Boden', 'ˈboːdn̩', 'floor', 'Böden', 'ˈbøːdn̩', 'floors'),
    ],
  },
  {
    id: 'de-long-short',
    language: 'de',
    title: 'Long or short vowel',
    sounds: [['aː', 'a'], ['oː', 'ɔ'], ['iː', 'ɪ'], ['yː', 'ʏ'], ['eː', 'ɛ'], ['øː', 'œ']],
    training: [
      pair('Staat', 'ʃtaːt', 'state; country', 'Stadt', 'ʃtat', 'city'),
      pair('Ofen', 'ˈoːfn̩', 'oven', 'offen', 'ˈɔfn̩', 'open'),
      pair('Miete', 'ˈmiːtə', 'rent', 'Mitte', 'ˈmɪtə', 'middle'),
      pair('Hüte', 'ˈhyːtə', 'hats', 'Hütte', 'ˈhʏtə', 'hut'),
      pair('bieten', 'ˈbiːtn̩', 'to offer', 'bitten', 'ˈbɪtn̩', 'to ask for'),
      pair('Beet', 'beːt', 'flower bed', 'Bett', 'bɛt', 'bed'),
    ],
    heldOut: [
      pair('Höhle', 'ˈhøːlə', 'cave', 'Hölle', 'ˈhœlə', 'hell'),
      pair('raten', 'ˈʁaːtn̩', 'to guess; to advise', 'Ratten', 'ˈʁatn̩', 'rats'),
    ],
  },
  {
    id: 'fr-u-ou',
    language: 'fr',
    title: 'u or ou',
    sounds: [['y', 'u']],
    training: [
      pair('rue', 'ʁy', 'street', 'roue', 'ʁu', 'wheel'),
      pair('tu', 'ty', 'you', 'tout', 'tu', 'everything; all'),
      pair('vu', 'vy', 'seen', 'vous', 'vu', 'you (formal or plural)'),
      pair('bulle', 'byl', 'bubble', 'boule', 'bul', 'ball'),
      pair('jus', 'ʒy', 'juice', 'joue', 'ʒu', 'cheek'),
      pair('dessus', 'dəsy', 'on top', 'dessous', 'dəsu', 'underneath'),
    ],
    heldOut: [
      pair('bu', 'by', 'drunk (past of drink)', 'bout', 'bu', 'end; tip'),
      pair('lu', 'ly', 'read (past)', 'loup', 'lu', 'wolf'),
    ],
  },
  {
    id: 'fr-on-an',
    language: 'fr',
    title: 'on or an',
    sounds: [['ɔ̃', 'ɑ̃']],
    training: [
      pair('son', 'sɔ̃', 'sound; his; her', 'sang', 'sɑ̃', 'blood'),
      pair('bon', 'bɔ̃', 'good', 'banc', 'bɑ̃', 'bench'),
      pair('long', 'lɔ̃', 'long', 'lent', 'lɑ̃', 'slow'),
      pair('blond', 'blɔ̃', 'blond', 'blanc', 'blɑ̃', 'white'),
      pair('vont', 'vɔ̃', '(they) go', 'vent', 'vɑ̃', 'wind'),
      pair('longue', 'lɔ̃ɡ', 'long (feminine)', 'langue', 'lɑ̃ɡ', 'tongue; language'),
    ],
    heldOut: [
      pair('ton', 'tɔ̃', 'your; tone', 'temps', 'tɑ̃', 'time; weather'),
      pair('savon', 'savɔ̃', 'soap', 'savant', 'savɑ̃', 'scholar'),
    ],
  },
  {
    id: 'fr-in-an',
    language: 'fr',
    title: 'in or an',
    sounds: [['ɛ̃', 'ɑ̃']],
    training: [
      pair('vin', 'vɛ̃', 'wine', 'vent', 'vɑ̃', 'wind'),
      pair('bain', 'bɛ̃', 'bath', 'banc', 'bɑ̃', 'bench'),
      pair('plein', 'plɛ̃', 'full', 'plan', 'plɑ̃', 'plan; map'),
      pair('grain', 'ɡʁɛ̃', 'grain', 'grand', 'ɡʁɑ̃', 'big; tall'),
      pair('pince', 'pɛ̃s', 'pliers; tongs', 'pense', 'pɑ̃s', '(I) think'),
      pair('atteindre', 'atɛ̃dʁ', 'to reach', 'attendre', 'atɑ̃dʁ', 'to wait'),
    ],
    heldOut: [
      pair('peindre', 'pɛ̃dʁ', 'to paint', 'pendre', 'pɑ̃dʁ', 'to hang'),
      pair('frein', 'fʁɛ̃', 'brake', 'franc', 'fʁɑ̃', 'frank; franc'),
    ],
  },
  {
    id: 'fr-s-z',
    language: 'fr',
    title: 's or z',
    sounds: [['s', 'z']],
    training: [
      pair('poisson', 'pwasɔ̃', 'fish', 'poison', 'pwazɔ̃', 'poison'),
      pair('dessert', 'desɛʁ', 'dessert', 'désert', 'dezɛʁ', 'desert'),
      pair('coussin', 'kusɛ̃', 'cushion', 'cousin', 'kuzɛ̃', 'cousin'),
      pair('douce', 'dus', 'soft; sweet (feminine)', 'douze', 'duz', 'twelve'),
      pair('russe', 'ʁys', 'Russian', 'ruse', 'ʁyz', 'trick'),
      pair('cesse', 'sɛs', '(it) stops', 'seize', 'sɛz', 'sixteen'),
    ],
    heldOut: [
      pair('chausse', 'ʃos', '(he, she) puts shoes on', 'chose', 'ʃoz', 'thing'),
      pair('visser', 'vise', 'to screw in', 'viser', 'vize', 'to aim'),
    ],
  },
  {
    id: 'en-p-b',
    language: 'en',
    title: 'p or b',
    sounds: [['p', 'b']],
    training: [
      pair('pig', 'pɪɡ', 'خنزير', 'big', 'bɪɡ', 'كبير'),
      pair('pack', 'pæk', 'حزم الأمتعة', 'back', 'bæk', 'ظهر'),
      pair('peach', 'piːtʃ', 'خوخ; دراق', 'beach', 'biːtʃ', 'شاطئ'),
      pair('pull', 'pʊl', 'سحب; شد', 'bull', 'bʊl', 'ثور'),
      pair('cup', 'kʌp', 'كوب; فنجان', 'cub', 'kʌb', 'صغير الأسد أو الدب'),
      pair('cap', 'kæp', 'قبعة', 'cab', 'kæb', 'سيارة أجرة'),
    ],
    heldOut: [
      pair('pill', 'pɪl', 'حبة دواء', 'bill', 'bɪl', 'فاتورة'),
      pair('rip', 'rɪp', 'مزق', 'rib', 'rɪb', 'ضلع'),
    ],
  },
  {
    id: 'en-f-v',
    language: 'en',
    title: 'f or v',
    sounds: [['f', 'v']],
    training: [
      pair('fan', 'fæn', 'مروحة; مشجع', 'van', 'væn', 'شاحنة صغيرة'),
      pair('few', 'fjuː', 'قليل', 'view', 'vjuː', 'منظر'),
      pair('ferry', 'ˈfɛri', 'عبارة لنقل الركاب', 'very', 'ˈvɛri', 'جدا'),
      pair('leaf', 'liːf', 'ورقة شجر', 'leave', 'liːv', 'غادر; ترك'),
      pair('safe', 'seɪf', 'آمن', 'save', 'seɪv', 'أنقذ; وفر'),
      pair('belief', 'bɪˈliːf', 'اعتقاد; إيمان', 'believe', 'bɪˈliːv', 'صدق; آمن بـ'),
    ],
    heldOut: [
      pair('fail', 'feɪl', 'فشل; رسب', 'veil', 'veɪl', 'خمار; حجاب'),
      pair('proof', 'pruːf', 'دليل; برهان', 'prove', 'pruːv', 'أثبت'),
    ],
  },
  {
    id: 'en-i-ee',
    language: 'en',
    title: 'i or ee',
    sounds: [['ɪ', 'iː']],
    training: [
      pair('ship', 'ʃɪp', 'سفينة', 'sheep', 'ʃiːp', 'خروف; غنم'),
      pair('sit', 'sɪt', 'جلس', 'seat', 'siːt', 'مقعد'),
      pair('chip', 'tʃɪp', 'رقاقة', 'cheap', 'tʃiːp', 'رخيص'),
      pair('hit', 'hɪt', 'ضرب', 'heat', 'hiːt', 'حرارة'),
      pair('rich', 'rɪtʃ', 'غني', 'reach', 'riːtʃ', 'وصل إلى'),
      pair('fit', 'fɪt', 'لائق بدنيا; ناسب', 'feet', 'fiːt', 'أقدام'),
    ],
    heldOut: [
      pair('slip', 'slɪp', 'انزلق', 'sleep', 'sliːp', 'نام'),
      pair('pick', 'pɪk', 'اختار; قطف', 'peak', 'piːk', 'قمة; ذروة'),
    ],
  },
  {
    id: 'en-e-i',
    language: 'en',
    title: 'e or i',
    sounds: [['ɛ', 'ɪ']],
    training: [
      pair('desk', 'dɛsk', 'مكتب', 'disk', 'dɪsk', 'قرص'),
      pair('left', 'lɛft', 'يسار; غادر', 'lift', 'lɪft', 'رفع; مصعد'),
      pair('set', 'sɛt', 'مجموعة; وضع', 'sit', 'sɪt', 'جلس'),
      pair('mess', 'mɛs', 'فوضى', 'miss', 'mɪs', 'اشتاق إلى; فاته'),
      pair('head', 'hɛd', 'رأس', 'hid', 'hɪd', 'اختبأ; أخفى'),
      pair('check', 'tʃɛk', 'تحقق من; فحص', 'chick', 'tʃɪk', 'كتكوت; فرخ'),
    ],
    heldOut: [
      pair('spell', 'spɛl', 'تهجى', 'spill', 'spɪl', 'سكب; أراق'),
      pair('bet', 'bɛt', 'راهن; رهان', 'bit', 'bɪt', 'قطعة صغيرة; قليلا'),
    ],
  },
]

export function contrastsOf(language: LanguageCode): SoundContrast[] {
  return SOUND_CONTRASTS.filter((c) => c.language === language)
}

/* ------------------------------------------------------------- Voices ---- */

/** A device voice, and whether it speaks without the internet. */
export interface SoundVoice extends DeviceVoice {
  name: string
  local: boolean
}

/**
 * The accents the pairs were written for. Others may say a pair alike or move the vowels: Indian English
 * v, New Zealand e and i, Canadian French nasal vowels. A tag without a region counts as standard.
 */
const VOICE_ACCENTS: Record<LanguageCode, readonly string[]> = {
  de: ['de', 'de-de', 'de-at'],
  fr: ['fr', 'fr-fr', 'fr-be', 'fr-ch'],
  en: ['en', 'en-us', 'en-gb', 'en-ca'],
}

/** Apple's joke and robot voices, which are listed as ordinary voices of a language. */
const NOVELTY_VOICE =
  /com\.apple\.eloquence|^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|eddy|flo|fred|good news|grandma|grandpa|hysterical|jester|junior|organ|pipe organ|ralph|reed|rocko|sandy|shelley|superstar|trinoids|whisper|wobble|zarvox)\b/i

/**
 * The voices a round may use: of the language, never another's, and in a standard accent while the device
 * has one. Offline, only those that need no internet.
 */
export function soundVoices<T extends SoundVoice>(voices: readonly T[], language: LanguageCode, online: boolean): T[] {
  const usable = voicesFor(voices, language).filter((v) => online || v.local)
  const real = usable.filter((v) => !NOVELTY_VOICE.test(v.name) && !NOVELTY_VOICE.test(v.id))
  const standard = real.filter((v) => VOICE_ACCENTS[language].includes(v.lang.toLowerCase().replace('_', '-')))
  return [standard, real, usable].find((list) => list.length) ?? []
}

/**
 * The voice of the next question: not the one before, and none in which the User heard a pair as the
 * same, while the device has another.
 */
export function nextVoice<T extends DeviceVoice>(voices: readonly T[], last: string | undefined, merged: ReadonlySet<string>, random: () => number = Math.random): T | undefined {
  const clear = voices.filter((v) => !merged.has(v.id))
  const from = clear.length ? clear : voices
  const others = from.filter((v) => v.id !== last)
  return shuffle([...(others.length ? others : from)], random)[0]
}

/* -------------------------------------------------------------- Round ---- */

/** Questions with feedback, then new words without. Together about two or three minutes. */
export const TRAINING_TRIALS = 12
export const NEW_WORD_TRIALS = 4
export const ROUND_TRIALS = TRAINING_TRIALS + NEW_WORD_TRIALS

export interface SoundTrial {
  pair: SoundPair
  /** Which of the two words is played. */
  answer: 0 | 1
  /** A held-out pair, asked without feedback. */
  heldOut: boolean
}

/** Every pair once in the order given, then again in new orders, never the same pair twice running. */
function repeatPairs(pairs: readonly SoundPair[], size: number, random: () => number): SoundPair[] {
  const out = [...pairs]
  while (out.length < size) {
    const again = shuffle([...pairs], random)
    if (again.length > 1 && again[0] === out[out.length - 1]) again.push(again.shift()!)
    out.push(...again)
  }
  return out.slice(0, size)
}

/** Each side the answer equally often, in random order. */
function sides(size: number, random: () => number): (0 | 1)[] {
  return shuffle(Array.from({ length: size }, (_, i) => (i % 2 ? 1 : 0)), random)
}

/** A round of one contrast. Pairs whose two words are both among `known` (the User's cards) come first. */
export function buildSoundRound(contrast: SoundContrast, known: ReadonlySet<string> = new Set(), random: () => number = Math.random): SoundTrial[] {
  const isKnown = (p: SoundPair) => p.every((w) => known.has(w.text))
  const trials = (pairs: readonly SoundPair[], size: number, heldOut: boolean): SoundTrial[] => {
    const shuffled = shuffle([...pairs], random)
    const ordered = [...shuffled.filter(isKnown), ...shuffled.filter((p) => !isKnown(p))]
    const answers = sides(size, random)
    return repeatPairs(ordered, size, random).map((p, i) => ({ pair: p, answer: answers[i], heldOut }))
  }
  return [...trials(contrast.training, TRAINING_TRIALS, false), ...trials(contrast.heldOut, NEW_WORD_TRIALS, true)]
}

/* ------------------------------------------------------------ Results ---- */

/** How a contrast has gone, kept on this device. Held-out pairs count only under `new…`. */
export interface SoundResult {
  right: number
  total: number
  newRight: number
  newTotal: number
  lastAt: number
}

export function addSoundAnswer(before: SoundResult | undefined, answer: { heldOut: boolean; correct: boolean }, now: number): SoundResult {
  const result = { right: 0, total: 0, newRight: 0, newTotal: 0, ...before, lastAt: now }
  const point = answer.correct ? 1 : 0
  return answer.heldOut
    ? { ...result, newRight: result.newRight + point, newTotal: result.newTotal + 1 }
    : { ...result, right: result.right + point, total: result.total + 1 }
}

/** The share of right answers, 0 to 1, of every pair asked. Undefined before the first answer. */
export function soundShare(result: SoundResult | undefined): number | undefined {
  const total = (result?.total ?? 0) + (result?.newTotal ?? 0)
  return result && total ? (result.right + result.newRight) / total : undefined
}

/** Below this share a contrast is suggested again before one never tried. Guessing gives 0.5. */
const HEARD_WELL = 0.8

/** The contrast to train now: the weakest one not heard well yet, else the first never tried, else the weakest. */
export function suggestContrast(contrasts: readonly SoundContrast[], results: Record<string, SoundResult>): SoundContrast | undefined {
  const share = (c: SoundContrast) => soundShare(results[c.id])
  const weakest = contrasts
    .filter((c) => share(c) !== undefined)
    .sort((a, b) => share(a)! - share(b)! || results[a.id].lastAt - results[b.id].lastAt)[0]
  if (weakest && share(weakest)! < HEARD_WELL) return weakest
  return contrasts.find((c) => share(c) === undefined) ?? weakest
}
