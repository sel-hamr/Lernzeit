// PROTOTYPE for issue 68. Sample material only; nothing is read from or written to the Library.
export type Lang = 'de' | 'fr' | 'en'
export const LANGS: Lang[] = ['de', 'fr', 'en']
export const NAME: Record<Lang, string> = { de: 'German', fr: 'French', en: 'English' }
export const NATIVE: Record<Lang, string> = { de: 'Deutsch', fr: 'Français', en: 'English' }

type Material = { decks: string[]; cards: { emoji: string; word: string; meaning: string }[]; stories: { title: string; level: string; text: string }[]; rows: Record<string, string[]> }
export const MATERIAL: Record<Lang, Material> = {
  de: {
    decks: ['Küche', 'Reisen', 'Verben A2'],
    cards: [
      { emoji: '🍎', word: 'der Apfel', meaning: 'apple' }, { emoji: '🥛', word: 'die Milch', meaning: 'milk' }, { emoji: '🍞', word: 'das Brot', meaning: 'bread' },
      { emoji: '🚆', word: 'der Zug', meaning: 'train' }, { emoji: '🧳', word: 'der Koffer', meaning: 'suitcase' }, { emoji: '🏃', word: 'laufen', meaning: 'to run' },
    ],
    stories: [{ title: 'Ein Morgen in Berlin', level: 'A2', text: 'Lena steht um sieben Uhr auf. Sie trinkt einen Kaffee und liest die Zeitung.' }, { title: 'Der verlorene Schlüssel', level: 'B1', text: 'Tom sucht seinen Schlüssel.' }],
    rows: { grammar: ['Der Dativ', 'Das Perfekt', 'Nebensätze mit „weil“'], questions: ['Was machst du am Wochenende?', 'Wo wohnst du?'], sentences: ['Ich freue mich auf das Wochenende.', 'Es kommt darauf an.'] },
  },
  fr: {
    decks: ['La cuisine', 'Le voyage'],
    cards: [
      { emoji: '🍎', word: 'la pomme', meaning: 'apple' }, { emoji: '🥛', word: 'le lait', meaning: 'milk' }, { emoji: '🍞', word: 'le pain', meaning: 'bread' },
      { emoji: '🚆', word: 'le train', meaning: 'train' }, { emoji: '🏫', word: "l'école", meaning: 'school' },
    ],
    stories: [{ title: 'Un matin à Lyon', level: 'A2', text: 'Camille se lève à sept heures. Elle boit un café et lit le journal.' }],
    rows: { grammar: ['Le passé composé', 'Les articles partitifs'], questions: ['Que fais-tu le week-end ?'], sentences: [] },
  },
  en: {
    decks: ['Kitchen', 'Travel'],
    cards: [
      { emoji: '🍎', word: 'apple', meaning: 'تفاحة' }, { emoji: '🥛', word: 'milk', meaning: 'حليب' }, { emoji: '🍞', word: 'bread', meaning: 'خبز' }, { emoji: '✈️', word: 'trip', meaning: 'رحلة؛ سفر' },
    ],
    stories: [{ title: 'A morning in Boston', level: 'A2', text: 'Maya gets up at seven. She drinks a coffee and reads the news.' }],
    rows: { grammar: ['Present perfect', 'Countable and uncountable nouns'], questions: ['What do you do on weekends?'], sentences: [] },
  },
}
const NOTHING: Material = { decks: [], cards: [], stories: [], rows: { grammar: [], questions: [], sentences: [] } }
export const material = (lang: Lang, englishEmpty: boolean) => (lang === 'en' && englishEmpty ? NOTHING : MATERIAL[lang])
