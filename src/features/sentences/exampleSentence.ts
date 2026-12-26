import type { LanguageCode } from '@lernzeit/core/languages'

/** A short look at a saved Sentence, for the page while the User has none. It is not saved anywhere. */
export interface ExampleSentence {
  text: string
  translation: string
  /** The notes, in the Meaning language. */
  notes: { word: string; meaning: string; why: string }[]
}

export const EXAMPLE_SENTENCE: Record<LanguageCode, ExampleSentence> = {
  de: {
    text: 'Ich gebe dem Kind einen Apfel.',
    translation: 'I am giving the child an apple.',
    notes: [
      { word: 'dem Kind', meaning: 'the child', why: 'Dativ: the person who receives something.' },
      { word: 'einen Apfel', meaning: 'an apple', why: 'Akkusativ: the thing that is given.' },
    ],
  },
  fr: {
    text: 'Elle a mangé une pomme.',
    translation: 'She ate an apple.',
    notes: [
      { word: 'a mangé', meaning: 'ate', why: 'Passé composé: a form of avoir, then mangé.' },
      { word: 'une pomme', meaning: 'an apple', why: 'une, because pomme is feminine.' },
    ],
  },
  en: {
    text: 'She works in a hospital.',
    translation: 'هي تعمل في مستشفى.',
    notes: [
      { word: 'works', meaning: 'تعمل', why: 'نضيف s إلى الفعل مع he و she و it.' },
      { word: 'a hospital', meaning: 'مستشفى', why: 'نستخدم a لأن الكلمة تبدأ بصوت ساكن.' },
    ],
  },
}
