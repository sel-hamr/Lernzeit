// PROTOTYPE: in-memory Sentences for the practice prototype. Wipe me.
// Shapes follow "What a Sentence holds" (issue #52). Nothing here is saved.

export interface ProtoWordNote {
  word: string
  alsoTap?: string[]
  baseForm: string
  partOfSpeech: string
  gender?: 'der' | 'die' | 'das'
  translation: string
  meaning: string
  whyHere: { form: string; position: string; grammarTopic?: string }
  forms?: string
  tip?: string
}

export interface ProtoSentence {
  id: string
  german: string
  translation: string
  source?: string
  grammar: { rule: string; why: string; grammarTopic?: string }[]
  words: ProtoWordNote[]
  createdAt: number
}

export const DAY = 86_400_000

export const SENTENCES: ProtoSentence[] = [
  {
    id: 's1',
    german: 'Kannst du mir bitte das Salz geben?',
    translation: 'Can you pass me the salt, please?',
    source: "Dinner at Anna's",
    createdAt: -20 * DAY,
    grammar: [
      { rule: 'A modal verb sends the other verb to the end, as an infinitive.', why: 'Kannst is the modal, so geben goes last, unchanged.', grammarTopic: 'Modalverben' },
      { rule: 'The person who receives something is in the Dativ.', why: 'You give the salt to me, so ich becomes mir.', grammarTopic: 'Der Dativ' },
    ],
    words: [
      { word: 'Kannst', baseForm: 'können', partOfSpeech: 'modal verb', translation: 'can', meaning: 'Asks whether someone is able to do something.', whyHere: { form: 'du-form of können: ending -st, and the ö becomes a.', position: 'First: a yes/no question starts with the verb.' }, forms: 'kann, konnte, hat gekonnt' },
      { word: 'du', baseForm: 'du', partOfSpeech: 'pronoun', translation: 'you', meaning: 'The informal you, for one person you know well.', whyHere: { form: 'Nominativ: du is the one who does the giving.', position: 'Right after the verb, as in every yes/no question.' } },
      { word: 'mir', baseForm: 'ich', partOfSpeech: 'pronoun', translation: 'me, to me', meaning: 'The person who gets something.', whyHere: { form: 'Dativ of ich: the person who receives.', position: 'Middle, before das Salz: a pronoun comes before a noun.', grammarTopic: 'Der Dativ' } },
      { word: 'bitte', baseForm: 'bitte', partOfSpeech: 'adverb', translation: 'please', meaning: 'Makes a request polite.', whyHere: { form: 'Never changes.', position: 'Just before the thing you ask for; it can also go first or last.' } },
      { word: 'das', baseForm: 'das', partOfSpeech: 'article', translation: 'the', meaning: 'The article of a neuter noun.', whyHere: { form: 'Neuter Akkusativ: das stays das.', position: 'Right before its noun.' } },
      { word: 'Salz', baseForm: 'Salz', partOfSpeech: 'noun', gender: 'das', translation: 'salt', meaning: 'The white stuff you put on food.', whyHere: { form: 'Akkusativ: the thing being given. Neuter nouns look the same.', position: 'After mir: the noun comes after the pronoun.' } },
      { word: 'geben', baseForm: 'geben', partOfSpeech: 'verb', translation: 'give, pass', meaning: 'To hand something to someone.', whyHere: { form: 'Infinitive: after a modal verb the second verb does not change.', position: 'Last: it closes the bracket that Kannst opened.', grammarTopic: 'Modalverben' }, forms: 'gibt, gab, hat gegeben', tip: 'e → i in du and er forms: du gibst, er gibt.' },
    ],
  },
  {
    id: 's2',
    german: 'Ich habe den Bus verpasst.',
    translation: 'I missed the bus.',
    source: 'Text to my boss',
    createdAt: -14 * DAY,
    grammar: [
      { rule: 'The Perfekt is haben or sein plus a Partizip II at the end.', why: 'habe is in second place and verpasst closes the sentence.', grammarTopic: 'Das Perfekt' },
      { rule: 'A masculine noun in the Akkusativ takes den.', why: 'The bus is what you missed, so der Bus becomes den Bus.', grammarTopic: 'Der Akkusativ' },
    ],
    words: [
      { word: 'Ich', baseForm: 'ich', partOfSpeech: 'pronoun', translation: 'I', meaning: 'Yourself, doing the action.', whyHere: { form: 'Nominativ: the subject.', position: 'First, as the subject of a plain statement.' } },
      { word: 'habe', baseForm: 'haben', partOfSpeech: 'verb', translation: 'have', meaning: 'Here a helper verb that makes the past.', whyHere: { form: 'ich-form of haben.', position: 'Second: the conjugated verb is always in second place.', grammarTopic: 'Das Perfekt' }, forms: 'hat, hatte, hat gehabt' },
      { word: 'den', baseForm: 'der', partOfSpeech: 'article', translation: 'the', meaning: 'The article of a masculine noun.', whyHere: { form: 'Masculine Akkusativ: der becomes den.', position: 'Right before its noun.', grammarTopic: 'Der Akkusativ' } },
      { word: 'Bus', baseForm: 'Bus', partOfSpeech: 'noun', gender: 'der', translation: 'bus', meaning: 'The vehicle that takes many people around town.', whyHere: { form: 'Akkusativ: the thing you missed. The noun itself does not change.', position: 'In the middle, between the two verb parts.' }, forms: 'die Busse' },
      { word: 'verpasst', baseForm: 'verpassen', partOfSpeech: 'verb', translation: 'missed', meaning: 'To be too late for something.', whyHere: { form: 'Partizip II without ge-: verpassen starts with the inseparable prefix ver-.', position: 'Last: the participle closes the Perfekt bracket.', grammarTopic: 'Das Perfekt' }, forms: 'verpasst, verpasste, hat verpasst', tip: 'ver-, be-, er-, zer- verbs never take ge-.' },
    ],
  },
  {
    id: 's3',
    german: 'Wenn es regnet, bleibe ich zu Hause.',
    translation: 'If it rains, I stay at home.',
    source: 'Weekend plans with Jonas',
    createdAt: -6 * DAY,
    grammar: [
      { rule: 'wenn sends the verb of its clause to the end.', why: 'regnet stands last before the comma.', grammarTopic: 'Nebensätze' },
      { rule: 'When a side clause comes first, the main clause starts with its verb.', why: 'The whole wenn-clause is position 1, so bleibe comes right after the comma.', grammarTopic: 'Nebensätze' },
    ],
    words: [
      { word: 'Wenn', baseForm: 'wenn', partOfSpeech: 'conjunction', translation: 'if, when', meaning: 'Opens a condition or a repeated time.', whyHere: { form: 'Never changes.', position: 'First: it opens the side clause.' } },
      { word: 'es', baseForm: 'es', partOfSpeech: 'pronoun', translation: 'it', meaning: 'An empty subject, as in English "it rains".', whyHere: { form: 'Nominativ: weather verbs always have es as their subject.', position: 'Right after wenn.' } },
      { word: 'regnet', baseForm: 'regnen', partOfSpeech: 'verb', translation: 'rains', meaning: 'Water falls from the sky.', whyHere: { form: 'es-form: -et, because the stem ends in gn.', position: 'Last in its clause: wenn sends the verb to the end.', grammarTopic: 'Nebensätze' } },
      { word: 'bleibe', baseForm: 'bleiben', partOfSpeech: 'verb', translation: 'stay', meaning: 'To not leave a place.', whyHere: { form: 'ich-form of bleiben.', position: 'First in the main clause: the wenn-clause took position 1, so the verb is second.', grammarTopic: 'Nebensätze' }, forms: 'bleibt, blieb, ist geblieben' },
      { word: 'ich', baseForm: 'ich', partOfSpeech: 'pronoun', translation: 'I', meaning: 'Yourself, doing the action.', whyHere: { form: 'Nominativ: the subject.', position: 'After the verb, because the verb had to stay second.' } },
      { word: 'zu', baseForm: 'zu', partOfSpeech: 'preposition', translation: 'at', meaning: 'Here part of the phrase zu Hause.', whyHere: { form: 'Never changes.', position: 'Before Hause.' } },
      { word: 'Hause', baseForm: 'Haus', partOfSpeech: 'noun', gender: 'das', translation: 'home', meaning: 'zu Hause means at home.', whyHere: { form: 'An old Dativ ending -e, kept only in this phrase.', position: 'Last: the place goes at the end here.' }, tip: 'nach Hause = going home; zu Hause = being at home.' },
    ],
  },
  {
    id: 's4',
    german: 'Wir steigen am Hauptbahnhof aus.',
    translation: 'We get off at the main station.',
    source: 'Train to Munich',
    createdAt: -30 * DAY,
    grammar: [
      { rule: 'A separable verb sends its prefix to the end.', why: 'aussteigen splits: steigen second, aus last.', grammarTopic: 'Trennbare Verben' },
      { rule: 'an + Dativ says where something happens.', why: 'You are at the station, not going to it, so an dem → am.', grammarTopic: 'Wechselpräpositionen' },
    ],
    words: [
      { word: 'Wir', baseForm: 'wir', partOfSpeech: 'pronoun', translation: 'we', meaning: 'You and others.', whyHere: { form: 'Nominativ: the subject.', position: 'First, as the subject.' } },
      { word: 'steigen', alsoTap: ['aus'], baseForm: 'aussteigen', partOfSpeech: 'separable verb', translation: 'get off', meaning: 'To leave a bus, train or car.', whyHere: { form: 'wir-form; the prefix aus splits off.', position: 'Second; its prefix aus goes to the very end.', grammarTopic: 'Trennbare Verben' }, forms: 'steigt aus, stieg aus, ist ausgestiegen', tip: 'einsteigen = get on, umsteigen = change trains.' },
      { word: 'am', baseForm: 'an + dem', partOfSpeech: 'preposition + article', translation: 'at the', meaning: 'an and dem joined into one word.', whyHere: { form: 'Dativ, because it says where, not where to.', position: 'Right before the place.', grammarTopic: 'Wechselpräpositionen' } },
      { word: 'Hauptbahnhof', baseForm: 'Hauptbahnhof', partOfSpeech: 'noun', gender: 'der', translation: 'main station', meaning: "A city's biggest train station.", whyHere: { form: 'Dativ after am; masculine nouns do not change here.', position: 'Between the verb and its prefix.' }, forms: 'die Hauptbahnhöfe', tip: 'Haupt (main) + Bahn (rail) + Hof (yard).' },
    ],
  },
  {
    id: 's5',
    german: 'Das hat mir sehr gut gefallen.',
    translation: 'I really liked that.',
    source: 'After the concert',
    createdAt: -2 * DAY,
    grammar: [
      { rule: 'With gefallen, the thing you like is the subject and you are in the Dativ.', why: 'Das pleases mir, the other way round from English.', grammarTopic: 'Der Dativ' },
      { rule: 'The Perfekt is haben or sein plus a Partizip II at the end.', why: 'hat is second and gefallen is last.', grammarTopic: 'Das Perfekt' },
    ],
    words: [
      { word: 'Das', baseForm: 'das', partOfSpeech: 'pronoun', translation: 'that', meaning: 'Points at something just mentioned.', whyHere: { form: 'Nominativ: the thing that pleases is the subject.', position: 'First: it is the topic of the sentence.' } },
      { word: 'hat', baseForm: 'haben', partOfSpeech: 'verb', translation: 'has', meaning: 'Here a helper verb that makes the past.', whyHere: { form: 'es-form of haben, agreeing with Das.', position: 'Second: the conjugated verb.' }, forms: 'hat, hatte, hat gehabt' },
      { word: 'mir', baseForm: 'ich', partOfSpeech: 'pronoun', translation: 'me, to me', meaning: 'The person who is pleased.', whyHere: { form: 'Dativ of ich: gefallen takes the Dativ.', position: 'Right after the verb: short pronouns come early.', grammarTopic: 'Der Dativ' } },
      { word: 'sehr', baseForm: 'sehr', partOfSpeech: 'adverb', translation: 'very', meaning: 'Makes the next word stronger.', whyHere: { form: 'Never changes.', position: 'Right before gut, the word it makes stronger.' } },
      { word: 'gut', baseForm: 'gut', partOfSpeech: 'adverb', translation: 'well', meaning: 'How much you liked it.', whyHere: { form: 'Adverbs have no ending.', position: 'Before the participle at the end.' }, forms: 'gut, besser, am besten' },
      { word: 'gefallen', baseForm: 'gefallen', partOfSpeech: 'verb', translation: 'pleased, liked', meaning: 'To be liked by someone.', whyHere: { form: 'Partizip II looks like the infinitive: the ge- is already there.', position: 'Last: it closes the Perfekt bracket.', grammarTopic: 'Das Perfekt' }, forms: 'gefällt, gefiel, hat gefallen', tip: 'Flip it: the thing is the subject, you are the Dativ.' },
    ],
  },
]

/** A word of the German, paired with its note in order; alsoTap words open the note that names them. */
export interface Token {
  text: string
  /** The word with punctuation stripped, or '' for a lone punctuation mark. */
  bare: string
  note?: ProtoWordNote
}

export function tokens(sentence: ProtoSentence): Token[] {
  const pending: { word: string; note: ProtoWordNote }[] = []
  let next = 0
  return sentence.german.split(' ').map((text) => {
    const bare = text.replace(/[.,!?;:]/g, '')
    const covered = pending.findIndex((p) => p.word === bare)
    if (covered >= 0) return { text, bare, note: pending.splice(covered, 1)[0].note }
    const note = sentence.words[next++]
    note?.alsoTap?.forEach((w) => pending.push({ word: w, note }))
    return { text, bare, note }
  })
}
