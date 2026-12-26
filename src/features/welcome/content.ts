import {
  BookOpen, CalendarDays, ChartNoAxesColumn, CloudOff, Coffee, Ear, Flame, GraduationCap, Layers, Lock, MessageCircleQuestionMark, Mic,
  Moon, Quote, Shapes, Smartphone, SquareKanban, Sun, Target, TextCursorInput, Timer, Users, type LucideIcon,
} from 'lucide-react'

/** All the words on the welcome page. The figures of the Starters are checked by content.test.ts. */

export const MENU = [
  ['The method', '#method'],
  ['Library', '#library'],
  ['How it works', '#how-it-works'],
  ['Tools', '#tools'],
  ['A day with it', '#moments'],
  ['Your pace', '#pace'],
  ['Get an account', '#account'],
  ['Questions', '#questions'],
] as const

export const PRACTICE: { icon: LucideIcon; label: string }[] = [
  { icon: Layers, label: 'Flashcards' },
  { icon: BookOpen, label: 'Stories' },
  { icon: GraduationCap, label: 'Grammar' },
  { icon: Quote, label: 'Sentences' },
  { icon: Timer, label: 'Focus timer' },
  { icon: MessageCircleQuestionMark, label: 'Questions' },
]

/** The three Learning languages, in turn in the headline. */
export const LANGUAGES = ['German', 'French', 'English'] as const

export const TAGLINE = 'Reading a list again only feels like learning. Being asked, just as a word starts to fade, is what makes it stay.'

export const METHOD = {
  recall: {
    name: 'Retrieval',
    title: 'Answer before you look',
    text: 'A card shows you the meaning or a picture, and you find the word yourself. Pulling it out of your own memory makes it stronger than reading it once more.',
    /** One word in each language, asked in its meaning language. */
    cards: [
      { ask: 'the train', from: 'en', answer: 'der Zug', to: 'de' },
      { ask: 'the train', from: 'en', answer: 'le train', to: 'fr' },
      { ask: 'القطار', from: 'ar', answer: 'the train', to: 'en' },
    ],
  },
  space: {
    name: 'Spacing',
    title: 'Meet it again at the right time',
    text: 'You rate how well you knew it, and that sets the next date. A word you know waits longer each time, and a word you miss comes back soon.',
    /** One word that goes well: when it comes back, and how long that is next to the others (0 to 1). */
    gaps: [['Today', 0.1], ['3 days', 0.22], ['10 days', 0.4], ['5 weeks', 0.68], ['4 months', 1]],
  },
  read: {
    name: 'Reading at your level',
    title: 'See the words at work',
    text: 'Short stories bring your words back in real sentences. Each one shows how much of it you know, so you can pick a text that is almost easy.',
    /** The start of a story in the French Starter; the words between stars are the marked ones. */
    story: 'Une journée à Paris',
    sentence: 'Léa *habite* à Paris. Elle a un petit *appartement* et un *chat*.',
  },
} as const

export const ACCOUNT_STEPS = [
  { title: 'Ask the Admin of your group', text: 'They run Lernzeit for the people you study with, and only they can add someone.' },
  { title: 'Get your first password', text: 'The Admin adds your email and tells you a password. You can change it later in Settings.' },
  { title: 'Log in and pick a language', text: 'Choose German, French or English. Your first cards are waiting on Today.' },
]

export const FEATURES = [
  {
    title: 'Cards that come back',
    text: 'Rate a card once and Lernzeit plans the rest. Easy words stay away for weeks, and hard ones return soon until they stick.',
  },
  {
    title: 'Stories at your level',
    text: 'Read short texts that start at A1, with the words you are learning marked on the page.',
  },
  {
    title: 'The rule behind it',
    text: 'Look up why a sentence works the way it does, read a few examples, then practise the same rule in a short round.',
  },
  {
    title: 'A goal for every day',
    text: 'Set the minutes once for each topic. The timer counts them down while you study.',
  },
]

export const CARD_DEMO = {
  prompt: 'Der Zug, the train',
  title: 'der Zug, die Züge',
  tabs: [
    ['Example', 'Der Zug nach Hamburg fährt um acht Uhr ab. The train to Hamburg leaves at eight. Say the sentence out loud before you turn the card, then rate how easy it was.'],
    ['Plural', 'Die Züge. The vowel changes and an -e is added, as in der Platz, die Plätze. The plural stands on the card next to the word, so you learn both in one go.'],
    ['Picture', 'A picture instead of a translation. You see the train, you think Zug, and English stays out of it.'],
  ],
} as const

export const STORY_DEMO = {
  stories: [
    ['Der Zug kommt später', '60 words', 'de'],
    ['Une journée à Paris', '73 words', 'fr'],
    ['A Day in London', '67 words', 'en'],
  ],
  points: ['Tap a word to see what it means.', 'Your own words are marked in the text.', 'See how much of a story you already know.'],
}

export const RULE_DEMO = {
  question: 'Why is it au café and not à le café?',
  answer: 'In French, à and le always join to au, and à and les join to aux. À la stays as it is. So it is au café, aux toilettes and à la gare.',
  sources: ['À with an article', 'Articles, table 2'],
}

export const GOAL_DEMO = [
  { icon: Flame, title: 'English, every day', text: '45 minutes, with a reminder', on: true },
  { icon: BookOpen, title: 'One story in the evening', text: 'Ten minutes before bed', on: true },
  { icon: CalendarDays, title: 'French at the weekend', text: 'Saturday and Sunday', on: false },
]

export const STEPS = [
  { title: 'Start from the Library', text: 'Decks, stories and grammar for three languages are ready on the first day. You only choose what to learn.' },
  { title: 'Open Today', text: 'Lernzeit works out which cards are due and puts a story and a rule next to them. You just begin.' },
  { title: 'Review, then stop', text: 'When the goal is reached the day is done. The timer says so and your history keeps it.' },
]
export const LAYERS = ['The Library', 'Your schedule', 'Today']

/** Left to right as on a wide screen: the outer, middle and inner tools of each side. */
export const TOOLS: { icon: LucideIcon; label: string; color: string }[] = [
  { icon: Layers, label: 'Flashcards', color: '#f2f4f3' },
  { icon: BookOpen, label: 'Stories', color: '#4c8dff' },
  { icon: Mic, label: 'Speak', color: '#f2675a' },
  { icon: Ear, label: 'Sounds', color: '#f5bd3d' },
  { icon: GraduationCap, label: 'Grammar', color: '#35b8e8' },
  { icon: TextCursorInput, label: 'Story recall', color: '#5a9bff' },
  { icon: Timer, label: 'Timer', color: '#d9dedb' },
  { icon: Target, label: 'Goals', color: '#f4736f' },
  { icon: ChartNoAxesColumn, label: 'History', color: '#a98bfa' },
  { icon: Quote, label: 'Sentences', color: '#3fcf8e' },
  { icon: SquareKanban, label: 'Board', color: '#e8ebe9' },
  { icon: Shapes, label: 'Genders', color: '#2fb5e6' },
]

/** What to ask Claude, once it is connected through the MCP server. */
export const CLAUDE_ASKS: { icon: LucideIcon; title: string; ask: string }[] = [
  {
    icon: Layers,
    title: 'Cards and decks',
    ask: 'Make cards from this photo of my textbook.',
  },
  {
    icon: BookOpen,
    title: 'Stories and grammar',
    ask: 'Write an A2 story with the words I know.',
  },
  {
    icon: Quote,
    title: 'Sentences and questions',
    ask: 'Check this sentence, explain it and save it.',
  },
  {
    icon: Timer,
    title: 'Docs, tasks and time',
    ask: 'How long did I study French this week?',
  },
]

export const PRIVACY = [
  { icon: Lock, title: 'Progress only you see', text: 'Your ratings, answers and study time belong to your account. Not even an Admin can open them.' },
  { icon: CloudOff, title: 'Works offline', text: 'The app keeps a copy on your device, so a train tunnel does not stop a review.' },
  { icon: Users, title: 'One shared Library', text: 'A small group studies from the same cards, and each person learns at their own speed.' },
  { icon: Smartphone, title: 'Web and Android', text: 'Start on the laptop and carry on with the phone. Both show the same cards and the same progress.' },
]

export const MOMENTS = [
  { icon: Coffee, name: 'With the first coffee', detail: '07:30, on the phone', text: 'Twelve cards are due before the kettle boils. Der or die, le or la: a quick game when you play it with every breakfast.' },
  { icon: Smartphone, name: 'On the way to work', detail: '08:15, without a signal', text: 'The tunnel takes the signal, not the review. Every rating is kept on the phone and goes up at the next station.' },
  { icon: Sun, name: 'After lunch', detail: '13:10, at the desk', text: 'One rule, six examples, ten sentences to fill in. Then the past tense is a little less strange than it was in the morning.' },
  { icon: Moon, name: 'Before bed', detail: '21:45, on the sofa', text: 'A short story with the lights low. Tap the word you forgot, read on to the end, and close the laptop.' },
]

export interface Figure {
  value: number
  before?: string
  after?: string
  text: string
}
export const FIGURES: Figure[] = [
  { value: 141, text: 'short stories ready to read, most of them in German' },
  { value: 74, text: 'grammar topics to look up and practise' },
  { value: 3, text: 'languages: German, French and English' },
  { value: 100, after: '%', text: 'of your reviews work without a connection' },
]

/** Minutes a day that add up to the same week, with or without Sunday. */
export const PACES = [
  { name: 'Light', text: 'For keeping a language warm.', week: 105, points: ['About ten cards a day', 'One story a week', 'A rule when you need it', 'Room for a missed day'] },
  { name: 'Steady', text: 'For learning something new every week.', week: 315, points: ['Every due card, every day', 'Three or four stories a week', 'One new rule every other day', 'Speaking questions at the weekend', 'A goal for each topic'] },
  { name: 'Intensive', text: 'For an exam, a move or a new job abroad.', week: 840, points: ['Everything in Steady', 'A story every evening', 'Whole decks in one round', 'Listening on the way home', 'Two focus blocks a day'] },
]
export const minutesADay = (week: number, restOnSunday: boolean) => Math.ceil(week / (restOnSunday ? 6 : 7))

export const QUESTIONS = [
  ['How do I get an account?', 'The Admin of your group adds you with your email and tells you a first password. There is no public sign up, so without such a group you cannot join yet.', 'Accounts'],
  ['Which languages can I learn?', 'German, French and English. German and French are explained in English, and English is explained in Arabic. You study one at a time and switch whenever you like.', 'Languages'],
  ['Does it work without a connection?', 'Yes. Once you have logged in, the app opens and saves on your device. What you did offline is sent up the next time you are connected.', 'Sync'],
  ['How does it know what is due?', 'Every rating moves the next date of that card. Easy cards wait longer each time, and a card you forget starts again with a short gap.', 'Reviews'],
  ['Can I add my own words?', 'Admins add the cards, stories and grammar that everyone studies from, so ask yours for a word you miss. You can make private topics for your own study time and goals.', 'Library'],
  ['Can I use it with friends?', 'Yes. A small group shares one Library, and each person has their own progress and goals. The Admin adds each of you.', 'People'],
  ['Do I need to install anything?', 'No. Lernzeit runs in the browser on a computer or a phone. You can also install it from the browser, and there is an Android app.', 'Devices'],
  ['What happens if I miss a day?', 'Nothing breaks. The cards wait, and Today shows the most urgent ones first in short rounds until you have caught up.', 'Today'],
] as const

/** Only what opens without an account: parts of this page, and the sign-in page. */
export const FOOTER: { title: string; links: [string, string][] }[] = [
  { title: 'Learn', links: [['The method', '#method'], ['Library', '#library'], ['How it works', '#how-it-works'], ['Tools', '#tools']] },
  { title: 'Your day', links: [['A day with it', '#moments'], ['Your pace', '#pace'], ['Privacy', '#privacy']] },
  { title: 'Start', links: [['Log in', '/login'], ['Get an account', '#account'], ['Questions', '#questions']] },
]

export const ACCENTS = [
  { id: 'mint', name: 'Mint', text: 'Fresh green', dark: '#52e5ab', light: '#0e9f72' },
  { id: 'amber', name: 'Amber', text: 'Warm orange', dark: '#ff8a4c', light: '#e2591b' },
  { id: 'berry', name: 'Berry', text: 'Pink and red', dark: '#ff6f9c', light: '#e23a6e' },
  { id: 'lake', name: 'Lake', text: 'Clear blue', dark: '#5c9dff', light: '#2a72ea' },
  { id: 'stone', name: 'Stone', text: 'No colour', dark: '#cfcfcb', light: '#4a4a47' },
] as const
export type Accent = (typeof ACCENTS)[number]['id']
