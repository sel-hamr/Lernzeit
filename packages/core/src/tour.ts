import { learningLanguage, type LanguageCode, type LearningLanguage } from './languages'
import { NEW_WORDS_PER_DAY } from './queue'
import { storyThemes } from './storyThemes'

/**
 * The tour of the app. A new User gets the short one (FIRST_TOUR_STOPS) once they have picked what they
 * learn; Settings starts the full one (TOUR_STOPS). Each stop points at one part of a page and says why
 * it helps you learn. src/app/Tour.tsx runs it with driver.js.
 */
export interface TourStop {
  id: string
  /** The feature it shows (a plugin id). The stop is left out while that feature is off. */
  feature?: string
  /** What the stop needs to make sense; it is left out without it. */
  needs?: TourNeed[]
  /** The page it is on, and may hold `:story`. A stop without one stays on the page you are on. */
  path?: string
  /** What it points at, as a CSS selector that may hold `:story`. A stop without one sits in the middle of the screen. */
  target?: string
  /** Something the tour does on the page first, such as tapping a word to open its note. */
  prepare?: TourAction
  side?: 'top' | 'right' | 'bottom' | 'left'
  align?: 'start' | 'center' | 'end'
  title: string
  /** HTML written here, never anything you typed, so it is safe to render. */
  body: string
}

/** A stop as it is written below. A body that names the Learning language, or what only an Admin has, is made for it. */
type TourTemplate = Omit<TourStop, 'body'> & { body: string | ((language: LearningLanguage, facts: TourFacts) => string) }

/**
 * cards: there are cards to practise. story: there is a story to open. notes / plain: that
 * story has word notes, or has none. recall: practice shows Show answer, not a typing box.
 * wide: the reader has room for the word panel beside the story. canEdit: the User is an Admin,
 * who may change the Library.
 */
export type TourNeed = 'cards' | 'story' | 'notes' | 'plain' | 'recall' | 'wide' | 'canEdit'

/** reveal-answer: presses Show answer on the practice screen. open-word-note: taps a word that has a note. */
export type TourAction = 'reveal-answer' | 'open-word-note'

/** What this browser has, which decides the stops that make sense. */
export interface TourFacts {
  /** The User's current Learning language. */
  language: LanguageCode
  cards: boolean
  /** The story the tour opens: the first one in the list with word notes, else the first one. */
  story?: string
  /** That story has word notes. */
  notes: boolean
  recall: boolean
  wide: boolean
  canEdit: boolean
}

/** The attribute a page puts on what a stop points at: <div data-tour="today-goals">. */
export function tourTarget(name: string): string {
  return `[data-tour="${name}"]`
}

/** "Why it helps": the reason under each stop. */
function why(text: string): string {
  return `<p class="lz-tour-why"><span>Why it helps</span>${text}</p>`
}

function hint(text: string): string {
  return `<p class="lz-tour-hint">${text}</p>`
}

/**
 * The forgetting curve: memory drops fast after you learn a word, and each
 * practice brings it back and makes the next drop slower.
 */
export const FORGETTING_CURVE = `<figure class="lz-tour-figure">
<svg viewBox="0 0 280 104" role="img" aria-label="Without practice, memory of a word drops fast. Each practice brings it back, and it fades more slowly every time.">
<path class="lz-tour-grid" d="M8 10H272M8 86H272"/>
<path class="lz-tour-forget" d="M8 10C16 58 42 80 272 84"/>
<path class="lz-tour-recall" pathLength="1" d="M8 10C15 40 34 54 72 58V10C86 30 106 40 142 44V10C160 22 188 28 216 30V10C236 15 254 18 272 19"/>
<circle class="lz-tour-dot" cx="72" cy="10" r="3.5"/><circle class="lz-tour-dot" cx="142" cy="10" r="3.5"/><circle class="lz-tour-dot" cx="216" cy="10" r="3.5"/>
<text x="8" y="100">learned</text><text x="72" y="100" text-anchor="middle">practise</text><text x="142" y="100" text-anchor="middle">practise</text><text x="216" y="100" text-anchor="middle">practise</text>
</svg>
<figcaption><span class="lz-tour-key lz-tour-key-recall"></span>with practice<span class="lz-tour-key lz-tour-key-forget"></span>without</figcaption>
</figure>`

/** How a story from your decks gets written, step by step. Every language has as many theme ideas as German. */
const STORY_STEPS = `<ol class="lz-tour-steps">
<li>Tick the decks: one, several or all of them.</li>
<li>Pick a level and a length, and say what it is about, or take one of ${storyThemes('de').length} theme ideas.</li>
<li>Copy the prompt and paste it into Claude.</li>
<li>Claude saves the story to your library, and it syncs here.</li>
</ol>`

/** A word of each language for each highlight colour: new, learning, known and not in a deck. */
const SAMPLE_WORDS: Record<LanguageCode, [string, string, string, string]> = {
  de: ['Haus', 'gehen', 'gut', 'Wald'],
  fr: ['maison', 'aller', 'bon', 'forêt'],
  en: ['house', 'go', 'good', 'forest'],
}

/** The reader's highlight colours, drawn with its own classes. */
function wordColours(code: LanguageCode, canEdit: boolean): string {
  const [fresh, learning, known, unknown] = SAMPLE_WORDS[code]
  return `<div class="lz-tour-words">
<span><span class="lz-tour-word lz-tour-word-new">${fresh}</span>in a deck, not studied yet</span>
<span><span class="lz-tour-word lz-tour-word-learning">${learning}</span>learning</span>
<span><span class="lz-tour-word lz-tour-word-known">${known}</span>known</span>
<span><span class="lz-tour-word">${unknown}</span>not in a deck${canEdit ? ': tap to add' : ''}</span>
</div>`
}

/** The reader colours German nouns by their article. */
const ARTICLE_COLOURS = ', and nouns take the colour of <span class="lz-tour-der">der</span>, <span class="lz-tour-die">die</span> or <span class="lz-tour-das">das</span>'

/** The menu: the sidebar, or the button that opens it on a phone. The page has both, and shows one. */
export const TOUR_MENU = 'aside nav[aria-label="Main"], header button[aria-label^="Menu"]'

/** The first tour: what a new User needs for a first day, on their own day's round. */
export const FIRST_TOUR_STOPS: TourTemplate[] = [
  {
    id: 'first-plan',
    feature: 'today',
    path: '/',
    target: tourTarget('today-plan'),
    side: 'bottom',
    align: 'start',
    title: 'Your plan for today',
    body: '<p>A few short steps, new every day. The blue button is always the next one.</p>',
  },
  {
    id: 'first-answer',
    feature: 'flashcards',
    needs: ['cards', 'recall'],
    path: '/flashcards/review',
    target: tourTarget('practice-card'),
    side: 'bottom',
    align: 'center',
    title: 'Guess, then look',
    body: '<p>Say the answer first, then press <b>Show answer</b>. A new word? Guess anyway: a wrong guess helps you remember it.</p>',
  },
  {
    id: 'first-rate',
    feature: 'flashcards',
    needs: ['cards', 'recall'],
    path: '/flashcards/review',
    prepare: 'reveal-answer',
    target: tourTarget('practice-rate'),
    side: 'top',
    align: 'center',
    title: 'Say how it went',
    body: '<p>Words you missed come back soon. Words you know come back days later, just before you would forget them.</p>',
  },
  {
    id: 'first-word',
    feature: 'stories',
    needs: ['notes'],
    path: '/stories/:story',
    prepare: 'open-word-note',
    target: tourTarget('word-note'),
    side: 'bottom',
    align: 'start',
    title: 'Tap any word in a story',
    body: '<p>You see what it means here, and why it has this form.</p>',
  },
  {
    id: 'first-story',
    feature: 'stories',
    needs: ['plain'],
    path: '/stories/:story',
    target: tourTarget('reader-text'),
    side: 'top',
    align: 'start',
    title: 'Tap any word in a story',
    body: ({ meaning }) => `<p>You see what it means in ${meaning.name}, and its card if it is in a deck. The speaker reads each paragraph out loud.</p>`,
  },
  {
    id: 'first-menu',
    path: '/',
    target: TOUR_MENU,
    side: 'right',
    align: 'start',
    title: 'Everything else is in the menu',
    body: '<p>Today is always the place to start. The full tour waits in Settings.</p>',
  },
]

/** The full tour, from Settings. */
export const TOUR_STOPS: TourTemplate[] = [
  {
    id: 'welcome',
    title: 'Welcome to Lernzeit',
    body:
      '<p>Each stop shows one part of the app, and why it helps you remember.</p>' +
      hint('Use the buttons or the arrow keys. Esc ends the tour.'),
  },
  {
    id: 'plan',
    feature: 'today',
    path: '/',
    target: tourTarget('today-plan'),
    side: 'bottom',
    align: 'start',
    title: 'Today: what to study next',
    body:
      '<p>Four short steps, in order: review your words, read a story, practise grammar, answer a few questions. The blue button is always the next one.</p>' +
      `<p><b>Start review</b> asks the cards that are due, and up to ${NEW_WORDS_PER_DAY} new words a day.</p>` +
      why('A card comes back just before you would forget it, so a few minutes a day do more than going through a whole deck again.'),
  },
  {
    id: 'today',
    feature: 'today',
    path: '/',
    target: tourTarget('today-goals'),
    side: 'bottom',
    align: 'start',
    title: 'Your daily goals',
    body:
      '<p>A topic can have a daily goal in minutes. The bars fill as you study, with the timer, flashcards, stories or grammar.</p>' +
      why('A little every day beats one long session a week. Short, regular practice is what your memory keeps.'),
  },
  {
    id: 'decks',
    feature: 'flashcards',
    path: '/flashcards',
    target: tourTarget('flashcards-decks'),
    side: 'bottom',
    align: 'start',
    title: 'Flashcards: your decks',
    body: (_, { canEdit }) =>
      '<p>Each deck is a tab with its number of cards, and the decks that don’t fit wait behind <b>more</b>, with a search. Open one to see its cards, and tap a card for its picture, examples and forms.' +
      (canEdit ? ' <b>Add card</b> makes your own.' : '') +
      '</p>',
  },
  {
    id: 'flashcards',
    feature: 'flashcards',
    path: '/flashcards',
    target: tourTarget('flashcards-practise'),
    side: 'bottom',
    align: 'end',
    title: 'Practise: words that stay',
    body: ({ name, meaning }) =>
      '<p>You forget most of a new word within a few days. Each time you pull it back from memory, just as it starts to fade, it stays longer. This is spaced recall, the best-tested way to remember.</p>' +
      FORGETTING_CURVE +
      `<p><b>Review today’s words</b> asks what is due, with a few new words. <b>Extra practice</b> asks more, due or not, from the open deck or from every deck. You pick how many questions, and the directions: a picture, ${meaning.name} → ${name} or ${name} → ${meaning.name}.</p>`,
  },
  {
    id: 'practice-card',
    feature: 'flashcards',
    needs: ['cards', 'recall'],
    path: '/flashcards/review',
    target: tourTarget('practice-card'),
    side: 'bottom',
    align: 'center',
    title: 'Answer from memory first',
    body:
      '<p>A card shows one side. Say the answer in your head, or out loud, before you look. Then press <b>Show answer</b> or Space.</p>' +
      why('Trying to remember, even when you get it wrong, teaches more than reading the answer again.'),
  },
  {
    id: 'practice-rate',
    feature: 'flashcards',
    needs: ['cards', 'recall'],
    path: '/flashcards/review',
    prepare: 'reveal-answer',
    target: tourTarget('practice-rate'),
    side: 'top',
    align: 'center',
    title: 'Rate how well you knew it',
    body:
      '<p>Be honest: your rating decides when the card comes back. A word you missed comes back in this round, a word you know after days.</p>' +
      '<p>A word you never met has its own three answers: <b>New to me</b>, <b>I knew it</b> and <b>Too easy</b>.</p>' +
      '<p>Each round is saved in Practice history, the clock on Flashcards.</p>' +
      why('Hard cards come back soon and easy ones step aside, so your time goes to the words you don’t know yet.'),
  },
  {
    id: 'stories',
    feature: 'stories',
    needs: ['canEdit'],
    path: '/stories',
    target: tourTarget('stories-ai'),
    side: 'bottom',
    align: 'end',
    title: 'Stories: write one with AI',
    body:
      '<p><b>Write with AI</b> asks Claude for a story made of the words you are learning:</p>' +
      STORY_STEPS +
      why('Your brain keeps a story far better than a list. A word met inside a scene comes with a picture and the words around it, so it is easier to find again.'),
  },
  {
    id: 'story-card',
    feature: 'stories',
    needs: ['story'],
    path: '/stories',
    target: 'a[href="/stories/:story"]',
    side: 'right',
    align: 'start',
    title: 'Pick a story you can read',
    body:
      '<p><b>Start here</b> is the best story for you now. The others come easiest first, each with its level, how many words are new to you and how long it takes. The bar fills with the words you know and are learning.</p>' +
      why('You learn new words best when almost every other word is familiar, so start with stories that are mostly in your decks.'),
  },
  {
    id: 'reader',
    feature: 'stories',
    needs: ['story'],
    path: '/stories/:story',
    target: tourTarget('reader-text'),
    side: 'top',
    align: 'start',
    title: 'Read with your decks',
    body: ({ code, meaning }, { canEdit }) =>
      `<p>Words from your decks light up by how well you know them${code === 'de' ? ARTICLE_COLOURS : ''}.</p>` +
      wordColours(code, canEdit) +
      `<p>The speaker next to each paragraph reads it out loud, and <b>Translation</b> shows it in ${meaning.name}.</p>`,
  },
  {
    id: 'word-note',
    feature: 'stories',
    needs: ['notes'],
    path: '/stories/:story',
    prepare: 'open-word-note',
    target: tourTarget('word-note'),
    side: 'bottom',
    align: 'start',
    title: 'Tap any word',
    body:
      '<p>A note pops up with what the word means here and why it has this form, such as a case ending or a past tense. The speaker says it for you.</p>' +
      why('Seeing why a word changes teaches the grammar in passing, right where you need it.'),
  },
  {
    id: 'word-card',
    feature: 'stories',
    needs: ['notes', 'wide'],
    path: '/stories/:story',
    target: '[data-word-panel]',
    side: 'left',
    align: 'start',
    title: 'Its card',
    body: (_, { canEdit }) =>
      '<p>Beside the story you see what the word means in this story, then your card with its picture and meaning.' +
      (canEdit ? ' A word that is not in a deck yet gets <b>Add to a deck</b>.' : '') +
      '</p>' +
      why('A word you meet while reading comes with a sentence to remember it by.'),
  },
  {
    id: 'timer',
    feature: 'timer',
    path: '/timer',
    target: tourTarget('timer-clock'),
    side: 'right',
    align: 'start',
    title: 'Focus timer: time that counts',
    body:
      '<p>Pick a topic, press start and do only that until the bell. Focus blocks with short breaks get more done than hours of half attention.</p>' +
      why('Every focused minute counts toward today’s goal, so you see the time you really studied, not the time you sat there.'),
  },
  {
    id: 'board',
    feature: 'board',
    path: '/board',
    target: tourTarget('board-add'),
    side: 'bottom',
    align: 'end',
    title: 'Board: park the idea, keep the focus',
    body:
      '<p>An idea or a to-do comes up in the middle of a focus block? Write it down here in a few seconds and go straight back to work.</p>' +
      why('Once a thought is written down, your head lets go of it. You stay focused and lose nothing.'),
  },
  {
    id: 'history',
    feature: 'history',
    path: '/history',
    target: tourTarget('history-stats'),
    side: 'bottom',
    align: 'start',
    title: 'History: see how you are doing',
    body:
      '<p>Your weeks at a glance: hours per topic, the days you hit every goal, and your study days in the last 16 weeks. Tap any day to see what you did.</p>' +
      why('Progress you can see keeps you going. A growing streak is a good reason to study today too.'),
  },
  {
    id: 'docs',
    feature: 'docs',
    needs: ['canEdit'],
    path: '/docs',
    target: tourTarget('docs-new'),
    side: 'bottom',
    align: 'end',
    title: 'Docs: notes next to your study',
    body:
      '<p>Save notes, grammar summaries or anything you want to read again. They open as a clean page, with headings to jump between.</p>' +
      why('Writing a rule down in your own words is a second way to learn it, and your AI can save docs here too.'),
  },
  {
    id: 'ai',
    path: '/settings',
    target: '#claude',
    side: 'top',
    align: 'start',
    title: 'Connect Claude',
    body: (_, { canEdit }) =>
      '<p>Connect Claude here, and you can ask it about what you study, also from your phone. ' +
      (canEdit ? 'It adds cards and decks, writes stories, saves docs and logs study time.' : 'It explains a sentence you met and saves it under Sentences for you.') +
      '</p>' +
      hint(canEdit ? 'Try asking: “Make 20 cards for ordering food, and a short story that uses them.”' : 'Try asking: “Explain this sentence and save it in Lernzeit.”'),
  },
  {
    id: 'audio',
    path: '/settings',
    target: '#flashcards-audio',
    side: 'top',
    align: 'start',
    title: 'Hear every word',
    body:
      '<p>Pick a voice and a speed. Cards and stories read words out loud, typing mode checks your spelling, and listening mode asks you to write what you hear.</p>' +
      why('Hearing and saying a word gives your memory one more way back to it.'),
  },
  {
    id: 'features',
    path: '/settings',
    target: '#features',
    side: 'top',
    align: 'start',
    title: 'Make it yours',
    body: '<p>Turn off what you don’t use and it leaves the menu. Nothing you saved in it is deleted, and you can turn it back on any time.</p>',
  },
  {
    id: 'done',
    path: '/',
    title: 'You’re ready',
    body:
      '<p>A good day in Lernzeit: open Today and do the next step of your plan. Ten minutes count.</p>' +
      hint('You can take this tour again any time from Settings.'),
  },
]

/** What a stop needs that this browser has. */
function hasNeed(need: TourNeed, facts: TourFacts): boolean {
  switch (need) {
    case 'story':
      return !!facts.story
    case 'notes':
      return !!facts.story && facts.notes
    case 'plain':
      return !!facts.story && !facts.notes
    default:
      return facts[need]
  }
}

/**
 * The stops to show: without those for features that are turned off or that
 * need what this browser lacks, with `:story` filled in and in the words of the Learning language.
 */
export function tourStops(enabledFeatures: readonly string[], facts: TourFacts, stops: readonly TourTemplate[] = TOUR_STOPS): TourStop[] {
  const language = learningLanguage(facts.language)
  const fill = (text?: string) => (text && facts.story ? text.replaceAll(':story', facts.story) : text)
  return stops
    .filter((stop) => (!stop.feature || enabledFeatures.includes(stop.feature)) && (stop.needs ?? []).every((need) => hasNeed(need, facts)))
    .map((stop) => ({ ...stop, path: fill(stop.path), target: fill(stop.target), body: typeof stop.body === 'string' ? stop.body : stop.body(language, facts) }))
}

/** Where the tour has to go before it can show a stop, or undefined to stay on this page. */
export function tourRoute(stop: TourStop, pathname: string): string | undefined {
  if (!stop.path) return undefined
  const here = pathname.replace(/\/+$/, '') || '/'
  return here === stop.path.split('?')[0] ? undefined : stop.path
}

/** The stops for a tour started on `pathname`: Settings asks for the full one, and anywhere else a new User gets the first one. */
export function stopsFor(pathname: string): readonly TourTemplate[] {
  return pathname.startsWith('/settings') ? TOUR_STOPS : FIRST_TOUR_STOPS
}
