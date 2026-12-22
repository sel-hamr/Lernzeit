/*
 * The forms French and English cards stand for in a text (docs/languages.md, "Tap-a-word"): what
 * the card holds, the regular endings of the language, and a list of irregular verbs. German's are
 * in reader.ts. As there, a form written on the card beats one built from an ending.
 */
import type { LanguageCode } from './languages'
import { alternatives, FormSet, INFLECTED, LISTED, withoutArticle, wordsOf } from './textWords'
import type { Conjugation } from './types'
import { kindOf, type Kind } from './wordCards'

type FormCard = Parameters<typeof kindOf>[0] & { german: string; conjugation?: Conjugation }

/** The words of each part of "aller – va – est allé" or of a tense line, alternatives split. */
function parts(text: string | undefined, language: LanguageCode): string[][] {
  if (!text) return []
  return text
    .split(/\s*[–—]\s*|\s+-\s+|\s*[,;]\s*/)
    .flatMap(alternatives)
    .map((part) => withoutArticle(wordsOf(part, language)))
    .filter((words) => words.length)
}

/* -------------------------------------------------------------- French ---- */

/** Present, imparfait, participle, futur and conditionnel of the verbs that do not follow the rules. */
const FRENCH_IRREGULAR: Record<string, string> = {
  être: 'suis es est sommes êtes sont étais était étions étiez étaient été serai seras sera serons serez seront serais serait seraient sois soit soient étant',
  avoir: 'ai as a avons avez ont avais avait avions aviez avaient eu eue eus eues aurai auras aura aurons aurez auront aurais aurait auraient aie ait aient ayant',
  aller: 'vais vas va allons allez vont allais allait allions alliez allaient allé allée allés allées irai iras ira irons irez iront irais irait iraient aille ailles aillent allant',
  faire: 'fais fait faisons faites font faisais faisait faisions faisiez faisaient faite faits faites ferai feras fera ferons ferez feront ferais ferait feraient fasse fassent faisant',
  pouvoir: 'peux peut pouvons pouvez peuvent pouvais pouvait pouvions pouviez pouvaient pu pourrai pourras pourra pourrons pourrez pourront pourrais pourrait pourraient puisse puissent',
  vouloir: 'veux veut voulons voulez veulent voulais voulait voulions vouliez voulaient voulu voudrai voudras voudra voudrons voudrez voudront voudrais voudrait voudraient veuille veuillent',
  devoir: 'dois doit devons devez doivent devais devait devions deviez devaient dû due dus dues devrai devras devra devrons devrez devront devrais devrait devraient doive doivent',
  savoir: 'sais sait savons savez savent savais savait savions saviez savaient su sue saurai sauras saura saurons saurez sauront saurais saurait sauraient sache sachent sachant',
  venir: 'viens vient venons venez viennent venais venait venions veniez venaient venu venue venus venues viendrai viendras viendra viendrons viendrez viendront viendrais viendrait viendraient vienne viennes',
  tenir: 'tiens tient tenons tenez tiennent tenais tenait tenions teniez tenaient tenu tenue tenus tenues tiendrai tiendras tiendra tiendrons tiendrez tiendront tiendrais tiendrait tienne',
  prendre: 'prends prend prenons prenez prennent prenais prenait prenions preniez prenaient pris prise prises prendrai prendras prendra prendrons prendrez prendront prendrais prendrait prenne prennent',
  mettre: 'mets met mettons mettez mettent mettais mettait mettions mettiez mettaient mis mise mises mettrai mettras mettra mettrons mettrez mettront mettrais mettrait mette mettent',
  dire: 'dis dit disons dites disent disais disait disions disiez disaient dite dits dites dirai diras dira dirons direz diront dirais dirait dise disent',
  voir: 'vois voit voyons voyez voient voyais voyait voyions voyiez voyaient vu vue vus vues verrai verras verra verrons verrez verront verrais verrait voie voient',
  partir: 'pars part partons partez partent partais partait partions partiez partaient parti partie partis parties partirai partiras partira partirons partirez partiront partirais partirait parte partent',
  sortir: 'sors sort sortons sortez sortent sortais sortait sortions sortiez sortaient sorti sortie sortis sorties sortirai sortiras sortira sortirons sortirez sortiront sortirais sortirait sorte sortent',
  dormir: 'dors dort dormons dormez dorment dormais dormait dormions dormiez dormaient dormi dormirai dormiras dormira dormirons dormirez dormiront dormirais dormirait dorme dorment',
  lire: 'lis lit lisons lisez lisent lisais lisait lisions lisiez lisaient lu lue lus lues lirai liras lira lirons lirez liront lirais lirait lise lisent',
  écrire: 'écris écrit écrivons écrivez écrivent écrivais écrivait écrivions écriviez écrivaient écrite écrits écrites écrirai écriras écrira écrirons écrirez écriront écrirais écrirait écrive écrivent',
  boire: 'bois boit buvons buvez boivent buvais buvait buvions buviez buvaient bu bue bus bues boirai boiras boira boirons boirez boiront boirais boirait boive boivent',
  connaître: 'connais connaît connaissons connaissez connaissent connaissais connaissait connaissions connaissiez connaissaient connu connue connus connues connaîtrai connaîtras connaîtra connaîtrons connaîtrez connaîtront',
  croire: 'crois croit croyons croyez croient croyais croyait croyions croyiez croyaient cru crue crus crues croirai croiras croira croirons croirez croiront croirais croirait croie croient',
  vivre: 'vis vit vivons vivez vivent vivais vivait vivions viviez vivaient vécu vécue vécus vécues vivrai vivras vivra vivrons vivrez vivront vivrais vivrait vive vivent',
  ouvrir: 'ouvre ouvres ouvrons ouvrez ouvrent ouvrais ouvrait ouvrions ouvriez ouvraient ouvert ouverte ouverts ouvertes ouvrirai ouvriras ouvrira ouvrirons ouvrirez ouvriront ouvrirais ouvrirait',
  recevoir: 'reçois reçoit recevons recevez reçoivent recevais recevait recevions receviez recevaient reçu reçue reçus reçues recevrai recevras recevra recevrons recevrez recevront recevrais recevrait',
  falloir: 'faut fallait fallu faudra faudrait faille',
  pleuvoir: 'pleut pleuvait plu pleuvra pleuvrait pleuve',
}

const ER_ENDINGS = ['e', 'es', 'ent', 'ons', 'ez', 'ais', 'ait', 'ions', 'iez', 'aient', 'é', 'ée', 'és', 'ées', 'ant', 'erai', 'eras', 'era', 'erons', 'erez', 'eront', 'erais', 'erait', 'erions', 'eriez', 'eraient']
const IR_ENDINGS = ['is', 'it', 'issons', 'issez', 'issent', 'issais', 'issait', 'issions', 'issiez', 'issaient', 'i', 'ie', 'ies', 'issant', 'irai', 'iras', 'ira', 'irons', 'irez', 'iront', 'irais', 'irait', 'iraient', 'isse']
const RE_ENDINGS = ['s', '', 'ons', 'ez', 'ent', 'ais', 'ait', 'ions', 'iez', 'aient', 'u', 'ue', 'us', 'ues', 'ant', 'rai', 'ras', 'ra', 'rons', 'rez', 'ront', 'rais', 'rait', 'raient', 'e', 'es']
/** The -er endings that leave the last e of the stem silent, so it takes a grave accent: lever → lève, préférer → préfère. */
const MUTE_ENDINGS = new Set(['e', 'es', 'ent', 'erai', 'eras', 'era', 'erons', 'erez', 'eront', 'erais', 'erait', 'erions', 'eriez', 'eraient'])

/** The irregular verb a verb is built on, and its prefix: comprendre is com + prendre, devenir de + venir. */
function irregularBase(infinitive: string): { prefix: string; forms: string[] } | undefined {
  if (FRENCH_IRREGULAR[infinitive]) return { prefix: '', forms: FRENCH_IRREGULAR[infinitive].split(' ') }
  const base = Object.keys(FRENCH_IRREGULAR)
    .filter((verb) => infinitive.endsWith(verb) && infinitive.length - verb.length >= 2)
    .sort((a, b) => b.length - a.length)[0]
  return base ? { prefix: infinitive.slice(0, -base.length), forms: FRENCH_IRREGULAR[base].split(' ') } : undefined
}

function addFrenchVerb(forms: FormSet, infinitive: string) {
  const irregular = irregularBase(infinitive)
  if (irregular) {
    for (const form of irregular.forms) forms.addWord(irregular.prefix + form, INFLECTED)
    return
  }
  const stem = infinitive.slice(0, -2)
  if (!stem) return
  if (infinitive.endsWith('er')) {
    // manger → mangeons, commencer → commençons; lever → lève, appeler → appelle.
    const soft = (ending: string) => (/^[ao]/.test(ending) ? (stem.endsWith('g') ? `${stem}e` : stem.endsWith('c') ? `${stem.slice(0, -1)}ç` : stem) : stem)
    const grave = /[eé][^aeiouyéè]+$/.test(stem) ? stem.replace(/[eé]([^aeiouyéè]+)$/, 'è$1') : undefined
    const doubled = /e[lt]$/.test(stem) ? stem + stem.slice(-1) : undefined
    for (const ending of ER_ENDINGS) {
      forms.addWord(soft(ending) + ending, INFLECTED)
      if (MUTE_ENDINGS.has(ending)) for (const other of [grave, doubled]) if (other) forms.addWord(other + ending, INFLECTED)
    }
  } else if (infinitive.endsWith('ir')) {
    for (const ending of IR_ENDINGS) forms.addWord(stem + ending, INFLECTED)
  } else if (infinitive.endsWith('re')) {
    for (const ending of RE_ENDINGS) forms.addWord(stem + ending, INFLECTED)
  }
}

/** A French noun or adjective in the plural: -s, -x after -eau, -eu and -au, and -al → -aux. */
function addFrenchPlural(forms: FormSet, word: string) {
  if (/(?:eau|eu|au)$/.test(word)) forms.addWord(`${word}x`, INFLECTED)
  else if (!/[sxz]$/.test(word)) forms.addWord(`${word}s`, INFLECTED)
  if (word.endsWith('al')) forms.addWord(`${word.slice(0, -2)}aux`, INFLECTED)
}

/** A past participle and its agreement: "allé" also stands for allée, allés, allées. */
function addParticiple(forms: FormSet, word: string) {
  forms.addWord(word, LISTED)
  for (const ending of ['e', 's', 'es']) forms.addWord(word + ending, INFLECTED)
}

/** The pronoun of a pronominal verb: "se lever", "s'appeler". */
const REFLEXIVE = new Set(['se', "s'"])

export function frenchForms(card: FormCard, forms: FormSet) {
  const kind = kindOf(card)
  for (const alternative of alternatives(card.german)) {
    const words = wordsOf(alternative, 'fr')
    // A noun is found without its article, which a story does not colour: "le" + "chien".
    const head = withoutArticle(words)
    forms.add(head, LISTED)
    // "se lever" is found in "lève"; "se" alone is not the verb.
    const verb = kind === 'verb' && words.length === 2 && REFLEXIVE.has(words[0]) ? words[1] : kind === 'verb' && head.length === 1 ? head[0] : undefined
    if (verb) {
      forms.addWord(verb, LISTED)
      addFrenchVerb(forms, verb)
    } else if (head.length === 1 && (kind === 'noun' || kind === 'adjective')) {
      addFrenchPlural(forms, head[0])
      if (kind === 'adjective') for (const ending of ['e', 'es']) forms.addWord(head[0] + ending, INFLECTED)
    }
  }
  for (const words of parts(card.plural, 'fr')) if (words.length === 1) forms.addWord(words[0], LISTED)
  for (const words of parts(card.feminine, 'fr')) {
    if (words.length !== 1) continue
    forms.addWord(words[0], LISTED)
    forms.addWord(`${words[0]}s`, INFLECTED)
  }
  // "aller – va – est allé" and the tense lines: the last word of each form, without être or avoir.
  // Only a participle agrees: the one at the end of the verb forms, and those of the passé composé.
  const last = (words: string[]) => words[words.length - 1]
  const verbForms = parts(card.verbForms, 'fr')
  verbForms.forEach((words, i) => (i >= 2 ? addParticiple(forms, last(words)) : forms.addWord(last(words), LISTED)))
  const { perfect, ...tenses } = card.conjugation ?? {}
  for (const words of parts(perfect, 'fr')) addParticiple(forms, last(words))
  for (const words of Object.values(tenses).flatMap((line) => parts(line, 'fr'))) forms.addWord(last(words), LISTED)
}

/* ------------------------------------------------------------- English ---- */

/** Past and participle of the verbs that do not follow the rules; be, have and do with every form. */
const ENGLISH_IRREGULAR: Record<string, string> = {
  be: 'am is are was were been being',
  have: 'has had having',
  do: 'does did done doing',
  go: 'went gone',
  get: 'got gotten',
  make: 'made',
  take: 'took taken',
  come: 'came come',
  see: 'saw seen',
  know: 'knew known',
  think: 'thought',
  give: 'gave given',
  find: 'found',
  tell: 'told',
  say: 'said',
  eat: 'ate eaten',
  drink: 'drank drunk',
  write: 'wrote written',
  read: 'read',
  run: 'ran run',
  swim: 'swam swum',
  sing: 'sang sung',
  buy: 'bought',
  bring: 'brought',
  teach: 'taught',
  catch: 'caught',
  leave: 'left',
  feel: 'felt',
  keep: 'kept',
  sleep: 'slept',
  meet: 'met',
  sit: 'sat',
  stand: 'stood',
  understand: 'understood',
  speak: 'spoke spoken',
  break: 'broke broken',
  choose: 'chose chosen',
  drive: 'drove driven',
  ride: 'rode ridden',
  fly: 'flew flown',
  forget: 'forgot forgotten',
  begin: 'began begun',
  wear: 'wore worn',
  win: 'won',
  lose: 'lost',
  pay: 'paid',
  send: 'sent',
  spend: 'spent',
  build: 'built',
  put: 'put',
  cut: 'cut',
  let: 'let',
  become: 'became become',
  fall: 'fell fallen',
  hold: 'held',
  hear: 'heard',
  sell: 'sold',
  grow: 'grew grown',
  throw: 'threw thrown',
  draw: 'drew drawn',
  wake: 'woke woken',
  lie: 'lay lain',
  mean: 'meant',
  can: 'could',
  will: 'would',
}

/** The last consonant doubled before an ending: stop → stopped, big → bigger. Longer words may too: begin → beginning. */
const doubles = (word: string) => /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(word)
const mayDouble = (word: string) => /[^aeiou][aeiou][^aeiouwxy]$/.test(word)

/** -s/-es and y → -ies, for nouns and verbs; -o takes either: photos, potatoes. */
function addEnglishS(forms: FormSet, word: string) {
  if (/[^aeiou]y$/.test(word)) forms.addWord(`${word.slice(0, -1)}ies`, INFLECTED)
  else if (/(?:s|x|z|ch|sh)$/.test(word)) forms.addWord(`${word}es`, INFLECTED)
  else forms.addWord(`${word}s`, INFLECTED)
  if (word.endsWith('o')) forms.addWord(`${word}es`, INFLECTED)
}

/** Modal verbs take no -s or -ing: "will" is not "willing". */
const MODALS = new Set(['can', 'could', 'will', 'would', 'shall', 'should', 'may', 'might', 'must'])

/** The forms of an English verb: listed past and participle of an irregular one, or -ed; -s and -ing. */
function englishVerbForms(verb: string): string[] {
  const set = new FormSet()
  const irregular = ENGLISH_IRREGULAR[verb]
  if (irregular) for (const form of irregular.split(' ')) set.addWord(form, INFLECTED)
  if (verb === 'be' || verb === 'have' || MODALS.has(verb)) return set.list().map((f) => f.words[0])
  addEnglishS(set, verb)
  const stems = [doubles(verb) ? verb + verb.slice(-1) : verb, ...(mayDouble(verb) && !doubles(verb) ? [verb + verb.slice(-1)] : [])]
  for (const stem of stems) {
    const ing = verb.endsWith('ie') ? `${verb.slice(0, -2)}ying` : /[^e]e$/.test(verb) ? `${verb.slice(0, -1)}ing` : `${stem}ing`
    set.addWord(ing, INFLECTED)
    if (irregular) continue
    const ed = verb.endsWith('e') ? `${verb}d` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ied` : `${stem}ed`
    set.addWord(ed, INFLECTED)
  }
  return set.list().map((f) => f.words[0])
}

/** -er and -est: big → bigger, nice → nicer, happy → happier. */
function addEnglishComparison(forms: FormSet, word: string) {
  const stem = word.endsWith('e') ? word.slice(0, -1) : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}i` : doubles(word) ? word + word.slice(-1) : word
  forms.addWord(`${stem}er`, INFLECTED)
  forms.addWord(`${stem}est`, INFLECTED)
}

export function englishForms(card: FormCard, forms: FormSet) {
  const kind: Kind | undefined = kindOf(card)
  for (const alternative of alternatives(card.german)) {
    const all = wordsOf(alternative, 'en')
    // A verb written with "to", as older cards may be.
    const words = kind === 'verb' && all.length > 1 && all[0] === 'to' ? all.slice(1) : all
    forms.add(words, LISTED)
    const head = withoutArticle(words)
    if (head !== words) forms.add(head, LISTED)
    if (kind === 'verb') {
      // "get up" is found in "got up", but "get" alone is not it.
      const [first, ...rest] = words
      for (const form of englishVerbForms(first)) forms.add([form, ...rest], INFLECTED)
      // "go – went – gone"; on "get up", "get – got – got" stands for "got up".
      for (const form of parts(card.verbForms, 'en')) forms.add(form.length === 1 ? [form[0], ...rest] : form, LISTED)
    } else if (head.length === 1 && kind === 'noun') addEnglishS(forms, head[0])
    else if (head.length === 1 && kind === 'adjective') addEnglishComparison(forms, head[0])
  }
  for (const words of parts(card.plural, 'en')) if (words.length === 1) forms.addWord(words[0], LISTED)
}

/* -------------------------------------------------------- Joined words ---- */

/** French words joined or elided, and the words they stand for: j' is je, du is de (le). */
const FRENCH_JOINED: Record<string, string[]> = {
  "j'": ['je'], "l'": ['le', 'la'], "d'": ['de'], "m'": ['me'], "t'": ['te'], "s'": ['se', 'si'], "n'": ['ne'], "c'": ['ce'],
  "qu'": ['que'], "lorsqu'": ['lorsque'], "puisqu'": ['puisque'], "jusqu'": ['jusque'], "quoiqu'": ['quoique'],
  du: ['de'], des: ['de'], au: ['à'], aux: ['à'],
}

/** English contractions whose first part is not the word: can't is can, won't is will. */
const ENGLISH_JOINED: Record<string, string[]> = { "can't": ['can'], "won't": ['will'], "shan't": ['shall'], "ain't": ['be'] }

/**
 * The words a joined word with no card of its own may be found by: "j'" → je, "du" → de, "don't"
 * → do, "John's" → John, "geht's" → geht.
 */
export function joinedWords(key: string, language: LanguageCode): string[] {
  if (language === 'fr') return FRENCH_JOINED[key] ?? []
  if (language === 'en' && ENGLISH_JOINED[key]) return ENGLISH_JOINED[key]
  const main = language === 'en' ? key.replace(/n't$/, '').replace(/'(?:s|re|ve|ll|d|m)$/, '') : key.replace(/'s$/, '')
  return main !== key && main ? [main] : []
}
