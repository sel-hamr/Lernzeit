import type { CallToolResult, McpServer, ToolAnnotations } from '@modelcontextprotocol/server'
import * as z from 'zod'
import {
  MAX_CARDS_PER_CALL,
  MAX_CARDS_PER_LIST,
  MAX_DECK_DELETE_CARDS,
  MAX_DOC_CHARS,
  MAX_DOC_TITLE,
  MAX_DOCS_PER_LIST,
  MAX_GRAMMAR_EXAMPLES_PER_CALL,
  MAX_GRAMMAR_EXERCISES_PER_CALL,
  MAX_GRAMMAR_TEXT,
  MAX_HINT_WORDS,
  MAX_QUESTION_CHARS,
  MAX_QUESTIONS_PER_CALL,
  MAX_QUESTIONS_PER_LIST,
  MAX_RULE_CHARS,
  MAX_SENTENCE_CHARS,
  MAX_SENTENCE_GRAMMAR,
  MAX_SENTENCE_NOTE_TEXT,
  MAX_SENTENCE_SOURCE,
  MAX_SENTENCE_WORDS,
  MAX_SENTENCES_PER_CALL,
  MAX_SENTENCES_PER_LIST,
  MAX_SET_NAME,
  MAX_STORIES_PER_LIST,
  MAX_STORY_CHARS,
  MAX_STORY_SENTENCE,
  MAX_STORY_TITLE,
  MAX_STORY_WORD_TEXT,
  MAX_STORY_WORDS,
  MAX_STUDY_DAYS,
  MAX_STUDY_MINUTES,
  MAX_TASKS_PER_LIST,
  BridgeError,
  toErrorBody,
  type ActionName,
  type ActionParams,
  type CreateStoryParams,
  type NewCard,
  type NewGrammarExercise,
  type NewQuestion,
  type NewSentence,
  type NewSentenceGrammar,
  type NewSentenceWord,
} from '@lernzeit/core/protocol'
import { LANGUAGE_CODES, LEARNING_LANGUAGES } from '@lernzeit/core/languages'
import type { StoryLevel, StoryWord } from '@lernzeit/core/types'
import { runAction } from '@lernzeit/core/actions'
import type { SignedInUser } from '../auth.ts'
import { BusyError, ChangeError } from '../changes.ts'
import type { Env } from '../env.ts'
import { LibraryRefused, createD1Store } from '../store.ts'

const topicField = z.string().min(1).describe('Topic name from list_topics, e.g. "German".')

/** The Learning language a tool that adds material must name. */
/** The three Learning languages in one line, for the fields that take one: "de: German, explained in English; …". */
const LANGUAGES_LINE = LEARNING_LANGUAGES.map((l) => `${l.code}: ${l.name}, explained in ${l.meaning.code === 'ar' ? 'Modern Standard Arabic' : l.meaning.name}`).join('; ')

const languageField = z.enum(LANGUAGE_CODES).describe(`The Learning language of the material. ${LANGUAGES_LINE}.`)

/** The Learning language a list tool reads. */
const readLanguageField = z
  .enum([...LANGUAGE_CODES, 'all'])
  .optional()
  .describe("Which Learning language to read: de, fr, en, or all. Defaults to the user's current one.")

/** Field names from before there were several Learning languages, each with its new name. */
type Renames = Record<string, string>
const CARD_RENAMES: Renames = { german: 'text', english: 'meaning', exampleDe: 'example', exampleEn: 'exampleMeaning' }

/**
 * `schema`, refusing a call that still uses an old field name: such a call saves nothing, and its
 * error names the new fields and `language` (docs/languages.md, "Claude (MCP)"). Each place is the
 * call itself, or each item of one of its lists.
 */
function withoutOldNames<S extends z.ZodType>(schema: S, places: { list?: string; renames: Renames }[], { language }: { language: boolean }) {
  return z.preprocess((input, ctx) => {
    const found = new Map<string, string>()
    const call = (input ?? {}) as Record<string, unknown>
    for (const { list, renames } of places) {
      const items = list ? (Array.isArray(call[list]) ? (call[list] as unknown[]) : []) : [call]
      for (const item of items) {
        if (!item || typeof item !== 'object') continue
        for (const [old, now] of Object.entries(renames)) if (Object.hasOwn(item, old)) found.set(old, now)
      }
    }
    if (found.size) {
      const names = [...found].map(([old, now]) => `${now} instead of ${old}`).join(', ')
      const also = language ? ', and name the Learning language in language (de, fr or en)' : ''
      ctx.addIssue({ code: 'custom', message: `The fields have new names for every Learning language: send ${names}${also}. Nothing was saved.` })
    }
    return input
  }, schema)
}

const newCard = z.object({
  text: z
    .string()
    .min(1)
    .describe(
      'The word or sentence in the Learning language. A German noun without its article ("Hund", with gender der); a French noun with its article ("le chien", "l’école"); an English noun bare ("dog"). For a cloze card, mark the gap: "Ich {{gehe}} nach Hause."',
    ),
  meaning: z.string().min(1).describe('The short meaning in the Meaning language: English for German and French ("dog"), Modern Standard Arabic for English ("كلب").'),
  type: z.enum(['word', 'sentence', 'cloze']).optional().describe('Defaults to cloze when text has {{…}}, otherwise word.'),
  partOfSpeech: z
    .string()
    .optional()
    .describe('Required on a word card: noun, verb, adjective, or another kind of word such as adverb. Only nouns are practised from the picture.'),
  gender: z.string().optional().describe('German nouns only: der, die or das.'),
  nounGender: z.string().optional().describe('French nouns only: m or f. Leave it out when the article hides it and you are not sure.'),
  plural: z.string().optional().describe('German: with its article, "die Hunde". French and English: irregular plurals only, "les chevaux", "children".'),
  feminine: z.string().optional().describe('French adjectives only, when it differs: "belle" for "beau".'),
  verbForms: z.string().optional().describe('For verbs: "gehen – ging – ist gegangen", "aller – va – est allé", "go – went – gone" (English verbs always, regular ones too).'),
  conjugation: z
    .object({
      present: z.string().optional(),
      past: z.string().optional(),
      perfect: z.string().optional(),
      future: z.string().optional(),
    })
    .optional()
    .describe(
      'German and French verbs: each tense as six forms separated by commas, one per person (ich, du, er/sie/es, wir, ihr, sie; je, tu, il/elle/on, nous, vous, ils/elles). ' +
        'German: present, past, perfect. French: present (présent), perfect (passé composé), past (imparfait), future (futur simple). English verbs have none. ' +
        'e.g. present "fahre, fährst, fährt, fahren, fahrt, fahren". Use – for a form that does not exist and / between two right spellings, "suis allé/suis allée". Grammar practice in the app asks exactly these forms.',
    ),
  example: z.string().optional().describe('A short example sentence in the Learning language.'),
  exampleMeaning: z.string().optional().describe('Its translation into the Meaning language.'),
  tags: z.array(z.string()).optional().describe('Extra tags, e.g. ["A1", "food"]. The tag "ai" is always added.'),
  emoji: z.string().optional().describe('One emoji shown as the picture, for words that have a clear one.'),
  imageQuery: z.string().optional().describe('Search words for finding a photo later.'),
}) satisfies z.ZodType<NewCard>

const noteText = z.string().min(1).max(MAX_STORY_WORD_TEXT)

/** A story note as Claude may send it: create_story checks its gender by the story's language, and skips only a note that does not fit. */
type SentStoryWord = Omit<StoryWord, 'gender' | 'nounGender'> & { gender?: string; nounGender?: string }

const storyWord = z.object({
  word: noteText.describe('One word, copied exactly from the story.'),
  sentence: z.string().min(1).max(MAX_STORY_SENTENCE).describe('The whole sentence it appears in, copied exactly from the story.'),
  alsoTap: z
    .array(noteText)
    .optional()
    .describe('Other words in that sentence that belong to it: the ein in "steigt ... ein", the pas in "ne ... pas", the up in "look it up".'),
  baseForm: noteText.describe('The dictionary form. A German noun without its article (set gender); a French noun with it ("la pomme"); an English noun bare.'),
  gender: z.string().optional().describe('German nouns only: der, die or das.'),
  nounGender: z.string().optional().describe('French nouns only: m or f, with the article in baseForm: "la pomme".'),
  partOfSpeech: noteText.describe('The kind of word: noun, verb, adjective, article, preposition…'),
  translation: noteText.describe('The short meaning in the Meaning language.'),
  meaning: noteText.optional().describe('One simple line that explains the word. Do not just repeat the translation. Leave it out on a short note.'),
  grammar: z
    .object({
      rule: noteText.describe('The rule, in one short sentence.'),
      why: noteText.describe('One or two short sentences on why the rule applies in this sentence: ending, case, tense or word order.'),
      example: z
        .object({
          text: noteText.describe('One new, easy sentence that uses the same rule.'),
          translation: noteText.describe('Its translation.'),
        })
        .describe('A new example of the rule.'),
    })
    .optional()
    .describe("Why the word has this form. Leave it out when the word's form has nothing to explain."),
  tip: noteText.optional().describe('One short tip or memory trick. Leave it out on a short note.'),
}) satisfies z.ZodType<SentStoryWord>

const CREATE_STORY_DESCRIPTION = `Saves a story for the student to read in Lernzeit, with teaching notes for every word that needs one. When the student taps a word, the app shows your note and can read the word aloud. The app has no AI of its own, so a word without a note gets no grammar help.

Write the story in its Learning language, and name it in language: de (German), fr (French) or en (English). Write the translation and all notes in its Meaning language: English for German and French, simple Modern Standard Arabic for English, with the English words in **bold**. The guide's section for the language says what its notes cover.

WHO YOU ARE
You are a smart, patient teacher. Your student is a beginner who gets bored or confused easily. Never assume they know any grammar words.

HOW TO WRITE EVERY NOTE
- Use very simple words and short sentences.
- Avoid jargon. If you need a grammar word, explain it right away: "the accusative (the form for the thing getting the action)".
- Teach with examples and comparisons, not theory. Compare with the Meaning language when it helps.
- Talk about this sentence, not grammar in general.
- Be warm, fun and encouraging. Never make the student feel slow.
- Put the words being explained in **bold**.

Bad: "Accusative masculine indefinite article after a transitive verb."
Good: "What does Lena buy? A coffee. **Kaffee** is a der word, so **ein** becomes **einen**."

WHICH WORDS TO EXPLAIN
Explain every word that needs help, up to ${MAX_STORY_WORDS} notes, and skip the rest. Never write a note just to fill the list.
- Full note, with meaning, grammar and tip: new or hard words, words whose ending or form changes, and words in a surprising place in the sentence.
- Short note, with only word, sentence, baseForm, partOfSpeech and translation: simple words where a translation is all the student needs.
- No note: names, and words the student surely knows at this level, such as und, ich or ist (et, je, est; and, I, is).
One note per word is enough, because it also shows on the same word in other sentences. If the same word does a different job in another sentence, give it another note. If the story has more than ${MAX_STORY_WORDS} different words, keep the ones that help most.

HOW TO FILL IN EACH WORD
- word: one word, copied exactly from the story.
- sentence: the whole sentence it appears in, copied exactly.
- alsoTap: other words in that sentence that belong to it, such as the ein in "steigt ... ein", the pas in "ne ... pas" or the up in "look it up".
- baseForm: the dictionary form. A German noun leaves out the article and sets gender (der, die, das); a French noun keeps it and sets nounGender (m, f): "la pomme"; an English noun has neither.
- partOfSpeech: the kind of word, such as noun, verb or adjective.
- translation: the short meaning in the Meaning language.
- meaning: one simple line that explains the word. Do not just repeat the translation.
- grammar.rule: the rule in one short sentence.
- grammar.why: one or two short sentences on why the rule applies in this sentence (ending, case, tense or word order).
- grammar.example: one new, easy sentence that uses the same rule, with its translation.
- tip: one short tip or memory trick.
Leave out grammar when the word's form has nothing to explain, and leave out meaning and tip on short notes. Never fill a field with something vague.

BEFORE YOU SEND
- Check that the story and every example are correct and natural.
- Check that each rule is true. If you are not sure about a rule, leave out grammar for that word.

AFTER YOU SEND
The result says how many notes were saved and lists any it skipped, with the reason. Fix those and send the same story text again with all the notes. Sending the same text in the same language never makes a copy: it returns the saved story and replaces its notes if you include words. A translation in the wrong script (Arabic for German or French, none for English) refuses the story. Each story gets the tag "ai".`

const cardRefs = z
  .array(z.string().min(1))
  .min(1)
  .max(MAX_CARDS_PER_CALL)
  .describe(
    'Each card by its id from list_cards (safest), or by its text as in create_cards, e.g. ["Hund", "Ich {{gehe}} nach Hause."]. ' +
      'Text ignores case and a leading German article, and names every card in the deck with that text.',
  )

const storyLevel =z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']) satisfies z.ZodType<StoryLevel>

const newQuestion = z.object({
  question: z.string().min(1).max(MAX_QUESTION_CHARS).describe('The question in the Learning language, e.g. "Was ist dein Beruf?"'),
  meaning: z.string().max(MAX_QUESTION_CHARS).optional().describe('Its translation into the Meaning language.'),
  suggested: z
    .string()
    .max(MAX_QUESTION_CHARS)
    .optional()
    .describe('A short model answer in the Learning language that shows the sentence pattern, e.g. "Ich bin Lehrerin."'),
  words: z
    .array(z.string().min(1).max(60))
    .max(MAX_HINT_WORDS)
    .optional()
    .describe('A few useful words for answering, shown as hints, e.g. ["Lehrer", "Ärztin", "arbeiten als"]. German and French nouns with their article.'),
  level: storyLevel.optional().describe('CEFR level of the question.'),
  tags: z.array(z.string()).optional().describe('Extra tags. The tag "ai" is always added.'),
}) satisfies z.ZodType<NewQuestion>

const grammarExercise = z.object({
  text: z
    .string()
    .min(1)
    .max(MAX_GRAMMAR_TEXT)
    .describe(
      'One sentence in the Learning language with one task. Fill the gap with choices: "Ich helfe {{dem|den|der}} Mann." (the first is right). Typed gap: "Du {{fährst}} zu schnell." ' +
        'Find the mistake: "Ich helfe {{den>dem}} Mann." (shows den, the fix is dem; mark one whole word). Word order: "~ Ich gebe dem Mann das Buch." ' +
        '(" / " adds another right order). Write the sentence: "Ich esse Pizza. (Perfekt) => Ich habe Pizza gegessen."',
    ),
  meaning: z.string().max(MAX_GRAMMAR_TEXT).optional().describe('The sentence in the Meaning language.'),
  why: z
    .string()
    .max(MAX_GRAMMAR_TEXT)
    .optional()
    .describe('One short sentence, in the Meaning language: why the answer is right, e.g. "helfen takes the dative: dem Mann."'),
}) satisfies z.ZodType<NewGrammarExercise>

const sentenceText = z.string().min(1).max(MAX_SENTENCE_NOTE_TEXT)
const grammarTopicRef = z
  .string()
  .min(1)
  .describe('The grammar topic this belongs to: its title or id from list_grammar_topics, e.g. "Der Dativ". Leave it out when no topic fits.')

const sentenceGrammar = z.object({
  rule: sentenceText.describe('One big rule the sentence teaches, in one short sentence.'),
  why: sentenceText.describe('Why it applies in this sentence.'),
  grammarTopic: grammarTopicRef.optional(),
}) satisfies z.ZodType<NewSentenceGrammar>

const sentenceWord = z.object({
  word: sentenceText.describe('The word as written in the sentence.'),
  alsoTap: z
    .array(sentenceText)
    .optional()
    .describe(
      'Only for a word whose other part comes later in the sentence: a German separable verb ("ein" on steigt in "Er steigt in den Bus ein."), a French negation or est-ce que ("pas" on n’), an English phrasal verb ("up" on look in "look it up"). That word then needs no note of its own.',
    ),
  baseForm: sentenceText.describe('The dictionary form. A German noun without its article (set gender); a French noun with it ("la pomme"); an English noun bare.'),
  partOfSpeech: sentenceText.describe('noun, verb, pronoun, article, preposition, adverb…'),
  gender: z.enum(['der', 'die', 'das']).optional().describe('Article of a German noun.'),
  nounGender: z.enum(['m', 'f']).optional().describe('Gender of a French noun, whose baseForm keeps its article: "la pomme".'),
  translation: sentenceText.describe('The short meaning in the Meaning language.'),
  meaning: sentenceText.describe('One simple line that explains the word. Do not just repeat the translation.'),
  whyHere: z
    .object({
      form: sentenceText.describe('Why the word looks like this here: case, ending, conjugation. e.g. "Dativ of ich: the person who receives".'),
      position: sentenceText.describe('Why it sits here, and what comes before and after. e.g. "before das Salz: a pronoun comes before a noun".'),
      grammarTopic: grammarTopicRef.optional(),
    })
    .describe('Why this word has this form and this place in this sentence. Word order is explained here.'),
  forms: sentenceText.optional().describe('The forms worth knowing, e.g. "geht, ging, ist gegangen" or "groß, größer, am größten".'),
  tip: sentenceText.optional().describe('A memory trick, when there is a good one.'),
}) satisfies z.ZodType<NewSentenceWord>

const newSentence = z.object({
  text: z.string().min(1).max(MAX_SENTENCE_CHARS).describe(`The sentence in the Learning language, corrected, up to ${MAX_SENTENCE_WORDS} words.`),
  translation: z.string().min(1).max(MAX_SENTENCE_CHARS).describe('One natural translation into the Meaning language, not a literal one.'),
  source: z.string().max(MAX_SENTENCE_SOURCE).optional().describe("One line on where the user met it, e.g. \"Dinner at Anna's\"."),
  grammar: z.array(sentenceGrammar).min(1).max(MAX_SENTENCE_GRAMMAR).describe(`1 to ${MAX_SENTENCE_GRAMMAR} big rules the sentence teaches.`),
  words: z
    .array(sentenceWord)
    .min(1)
    .max(MAX_SENTENCE_WORDS)
    .describe(
      'A note on every word, in sentence order, one per occurrence. Punctuation and numbers in digits need none; a hyphenated word is one word. French: an elided piece is its own word (l’ + école). English: a contraction or possessive is one word (don’t, John’s).',
    ),
}) satisfies z.ZodType<NewSentence>

const SENTENCE_RENAMES: Renames = { german: 'text' }

const CREATE_SENTENCES_DESCRIPTION = `Saves up to ${MAX_SENTENCES_PER_CALL} sentences of one Learning language the user wants to remember, each with a note on every word. They are the user's own: only they see them, and every user can save them, Normal users included. The user studies them in Lernzeit one at a time by reading them again, and taps a word to see your note. The app has no AI of its own, so your notes are all the help they get.

BEFORE YOU SAVE
- Tell the sentence's language from the sentence and name it in language: de (German), fr (French) or en (English). If it is really in another of the three than the user said, save it in that language and tell them.
- Check the sentence. If something was wrong, save the corrected sentence and tell the user in the chat what you changed and why. The wrong version is not kept.

HOW TO WRITE IT
- translation: one natural translation into the Meaning language (English for German and French, simple Modern Standard Arabic for English), not a literal one. Its script is checked.
- grammar: 1 to ${MAX_SENTENCE_GRAMMAR} big rules the sentence teaches, each with why it applies here.
- words: a note on every word, in sentence order, one per occurrence: in "Das ist das Buch." each das gets its own note. Skip punctuation; a hyphenated word is one word. When a word's other part comes later (a German separable verb "steigt … ein", a French "ne … pas", an English phrasal verb "look … up"), put that part in alsoTap of the word's note, and give it no note of its own. The guide's section for the language says what counts as one word.
- whyHere.form says why the word looks like this here (case, ending, conjugation); whyHere.position says why it sits here and what comes before and after. Word order is explained there.
- Use simple words and short sentences, explain every grammar word you use, and talk about this sentence, not grammar in general.
- Link a grammar point or a word to a grammar topic with its title or id from list_grammar_topics, when one fits.

AFTER YOU SEND
A sentence the user already has in that language (same text, ignoring case and the final punctuation) is skipped and listed under "skipped" with its id. If any sentence is invalid, nothing is saved: the error names the sentence and the word without a note. Fix it and send them all again.`

const look: ToolAnnotations ={ readOnlyHint: true, openWorldHint: false }
const add: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }
/** For a tool that deletes or overwrites what is there. */
const destroy: ToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

function reply(value: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] }
}

function failure({ code, message }: { code: string; message: string }): CallToolResult {
  return { content: [{ type: 'text', text: `${message} [${code}]` }], isError: true }
}

/** What a tool call answers when the cause is not one the AI can fix. The cause goes to the Worker's log. */
const SAVE_FAILED = 'Lernzeit could not do that. Try again.'

/**
 * How many times a call runs when something else keeps writing in the meantime. Each run is at most
 * about 10 D1 queries (worker/test/actions.test.ts), so the last stays under the Free plan's 50.
 */
export const MAX_TOOL_ATTEMPTS = 4

/** What a Normal user's call to a tool that changes the Library answers. */
const ADMIN_ONLY = {
  code: 'admin_only',
  message:
    'Only an Admin can change the Library (decks, cards, stories, questions, grammar and docs). This user is a Normal user: they can read it, ' +
    'and add their own tasks (create_task), study time (log_study_time) and Sentences (create_sentences, update_sentence, delete_sentences). Offer the material in the chat instead, or suggest asking an Admin to add it.',
}

/** A message for a failed call, in words the AI can act on. Returns undefined for a cause it cannot explain. */
export function explain(error: unknown): { code: string; message: string } | undefined {
  if (error instanceof BridgeError) return toErrorBody(error)
  if (error instanceof LibraryRefused) return ADMIN_ONLY
  // A write too large for one D1 value. Any other ChangeError is a record the action itself built wrong.
  if (error instanceof ChangeError && error.status === 413) {
    return {
      code: 'too_large',
      message: `${error.message} Split the request into smaller calls, for example with fewer cards or shorter texts in each, and try again.`,
    }
  }
  return undefined
}

/**
 * Runs one tool call for `user` on a store of its own, which refuses a Library write unless they
 * are an Admin. When the library changed while it ran (BusyError: another call or a device's push
 * wrote first), it runs again on a new store, up to MAX_TOOL_ATTEMPTS runs in all, so concurrent
 * calls never lose each other's writes.
 */
export async function runTool<A extends ActionName>(db: D1Database, user: SignedInUser, action: A, params: ActionParams<A>): Promise<CallToolResult> {
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        return reply(await runAction(await createD1Store(db, user.id, user.role), action, params))
      } catch (error) {
        if (!(error instanceof BusyError) || attempt >= MAX_TOOL_ATTEMPTS) throw error
        // A short random wait, so calls that collided do not collide again in step.
        await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 100))
      }
    }
  } catch (error) {
    if (error instanceof BusyError) return failure({ code: 'busy', message: 'Lernzeit was busy; try again.' })
    const known = explain(error)
    if (known) return failure(known)
    console.error(`Lernzeit tool ${action} failed`, error)
    return failure({ code: 'internal', message: SAVE_FAILED })
  }
}

/**
 * Registers the Lernzeit tools for `user`. Each call makes its own D1 store for them (a store serves
 * one call: runAction commits what it staged, and the store must not be reused afterwards).
 *
 * Every User gets the same tools. The ones that change the Library (`change`) answer a Normal user
 * with ADMIN_ONLY before running anything, even when the call would have changed nothing (a deck
 * that already exists); the store refuses their Library writes as well, so a tool that writes the
 * Library through `run` by mistake still stores nothing of it.
 */
export function registerTools(server: McpServer, env: Env, user: SignedInUser) {
  const run = <A extends ActionName>(action: A, params: ActionParams<A>): Promise<CallToolResult> => runTool(env.DB, user, action, params)
  const change = <A extends ActionName>(action: A, params: ActionParams<A>): Promise<CallToolResult> =>
    user.role === 'admin' ? run(action, params) : Promise.resolve(failure(ADMIN_ONLY))

  server.registerTool(
    'list_topics',
    {
      title: 'List topics',
      description:
        "Lists the study topics, such as German and AI: the shared library's, then the User's own private topics. Study time and tasks belong to any topic; decks and stories only to a library topic.",
            annotations: look,
    },
    () => run('list_topics', {}),
  )

  server.registerTool(
    'list_decks',
    {
      title: 'List decks',
      description:
        "Lists the flashcard decks of one Learning language (the user's current one unless you ask for another, or all) with their language, topic and number of cards, and how many decks the other languages have. Call it before create_cards to pick a deck.",
      inputSchema: z.object({ language: readLanguageField }),
      annotations: look,
    },
    (params) => run('list_decks', params),
  )

  server.registerTool(
    'list_cards',
    {
      title: 'List flashcards',
      description: `Reads flashcards with all their fields and an id, in deck order, up to ${MAX_CARDS_PER_LIST} at a time: one deck's, or every deck's of one Learning language. "total" says how many match; pass offset to read the next page. "otherLanguages" says how many cards the other languages have. Review progress is not included.`,
      inputSchema: z.object({
        deck: z.string().min(1).optional().describe('Deck name or id, from list_decks. Leave it out to read every deck of the language.'),
        language: readLanguageField,
        search: z.string().optional().describe('Text in the card’s text, with its article, or in its meaning, ignoring case, e.g. "der hund" or "dog".'),
        tag: z.string().optional().describe('Only cards with this tag, e.g. "ai" or "A1".'),
        limit: z.number().int().min(1).max(MAX_CARDS_PER_LIST).optional().describe(`Defaults to ${MAX_CARDS_PER_LIST}.`),
        offset: z.number().int().min(0).optional().describe('Cards to skip, for the next page. Defaults to 0.'),
      }),
      annotations: look,
    },
    (params) => run('list_cards', params),
  )

  server.registerTool(
    'create_deck',
    {
      title: 'Create a deck',
      description:
        'Creates a flashcard deck in one Learning language; its cards take that language, which never changes. If the language already has a deck with that name, it is returned instead.',
      inputSchema: z.object({
        language: languageField,
        name: z.string().min(1).describe('Deck name, in English, e.g. "Food".'),
        topic: topicField.optional().describe('Topic whose study time the reviews count toward.'),
      }),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('create_deck', params),
  )

  server.registerTool(
    'create_cards',
    {
      title: 'Add flashcards',
      description:
        `Adds up to ${MAX_CARDS_PER_CALL} flashcards to a deck. They take the deck's Learning language. Each card is tagged "ai". A card whose text is already in the deck is skipped and listed under "skipped". ` +
        'A card that does not fit its language (a gender it does not have, a meaning in the wrong script, no partOfSpeech on a word card) refuses the whole call, and the error names the card and the fix.',
      inputSchema: withoutOldNames(
        z.object({
          deck: z.string().min(1).describe('Deck name or id, from list_decks.'),
          cards: z.array(newCard).min(1).max(MAX_CARDS_PER_CALL),
        }),
        [{ list: 'cards', renames: CARD_RENAMES }],
        { language: false },
      ),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('create_cards', params),
  )

  server.registerTool(
    'move_cards',
    {
      title: 'Move flashcards',
      description: `Moves up to ${MAX_CARDS_PER_CALL} flashcards to another deck of the same Learning language, keeping their review progress; a deck of another language is refused. A card whose text the target deck already has stays where it is and is listed under "skipped". Cards that match nothing are listed under "notFound".`,
      inputSchema: z.object({
        deck: z.string().min(1).describe('Deck name or id the cards are in, from list_decks.'),
        to: z.string().min(1).describe('Deck name or id to move them to. Create it first with create_deck if it is new.'),
        cards: cardRefs,
      }),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('move_cards', params),
  )

  server.registerTool(
    'delete_cards',
    {
      title: 'Delete flashcards',
      description: `Deletes up to ${MAX_CARDS_PER_CALL} flashcards from a deck with all their review progress. This cannot be undone, so ask the user first. Cards that match nothing are listed under "notFound".`,
      inputSchema: z.object({
        deck: z.string().min(1).describe('Deck name or id, from list_decks.'),
        cards: cardRefs,
      }),
      annotations: destroy,
    },
    (params) => change('delete_cards', params),
  )

  server.registerTool(
    'delete_deck',
    {
      title: 'Delete a deck',
      description:
        'Deletes a deck with all its cards and their review progress. This cannot be undone, so tell the user the deck and how many cards it has, and ask first. ' +
        `cardCount must match the deck, or nothing is deleted. A deck with more than ${MAX_DECK_DELETE_CARDS} cards cannot be deleted in one call: empty it with delete_cards first.`,
      inputSchema: z.object({
        deck: z.string().min(1).describe('Deck name or id, from list_decks.'),
        cardCount: z.number().int().min(0).describe('The number of cards in the deck, from list_decks, as you told the user.'),
      }),
      annotations: destroy,
    },
    (params) => change('delete_deck', params),
  )

  server.registerTool(
    'list_stories',
    {
      title: 'List stories',
      description: `Lists the stories of one Learning language on the Stories page, newest first, up to ${MAX_STORIES_PER_LIST} at a time, without their text: title, language, level, length, tags, how many teaching notes they have, and how often the user read them. "total" says how many match; pass offset for the next page. "otherLanguages" says how many stories the other languages have. Call read_story for the text.`,
      inputSchema: z.object({
        language: readLanguageField,
        search: z.string().min(1).optional().describe('Text in the title, the story or its translation, ignoring case and accents.'),
        tag: z.string().min(1).optional().describe('Only stories with this tag, e.g. "ai".'),
        level: storyLevel.optional(),
        limit: z.number().int().min(1).max(MAX_STORIES_PER_LIST).optional().describe(`Defaults to ${MAX_STORIES_PER_LIST}.`),
        offset: z.number().int().min(0).optional().describe('Stories to skip, for the next page. Defaults to 0.'),
      }),
      annotations: look,
    },
    (params) => run('list_stories', params),
  )

  server.registerTool(
    'read_story',
    {
      title: 'Read a story',
      description:
        'Returns one story with its text and translation. Use it to talk about a story with the user, quiz them on it, explain its grammar, or pick its words for cards. ' +
        'With withNotes it also returns the teaching notes; to improve them, send the same text to create_story with the new notes.',
      inputSchema: z.object({
        story: z.string().min(1).describe('Story id from list_stories, or its exact title. A title used in several languages needs the id.'),
        withNotes: z.boolean().optional().describe('Also return the teaching notes on its words. Defaults to false.'),
      }),
      annotations: look,
    },
    (params) => run('read_story', params),
  )

  server.registerTool(
    'create_story',
    {
      title: 'Add a story',
      description: CREATE_STORY_DESCRIPTION,
      inputSchema: z.object({
        language: languageField,
        title: z.string().min(1).max(MAX_STORY_TITLE).describe('Title in the Learning language, e.g. "Im Café".'),
        text: z.string().min(1).max(MAX_STORY_CHARS).describe('The story in the Learning language. Separate paragraphs with an empty line.'),
        translation: z
          .string()
          .max(MAX_STORY_CHARS)
          .optional()
          .describe('Translation into the Meaning language with the same paragraphs, so each one can show under its story paragraph.'),
        level: storyLevel.optional().describe('CEFR level of the text.'),
        tags: z.array(z.string()).optional().describe('Extra tags, e.g. ["food"]. The tag "ai" is always added.'),
        topic: topicField.optional().describe('Topic that reading time counts toward, e.g. "French". Defaults to the topic of the first deck.'),
        words: z.array(storyWord).max(MAX_STORY_WORDS).optional().describe('Teaching notes on the words that need one: full notes on hard words, short notes on simple ones.'),
      }),
      annotations: { ...add, idempotentHint: true },
    },
    // The action checks each note's gender itself (an AI app could send anything), so the looser note type is safe here.
    (params) => change('create_story', params as CreateStoryParams),
  )

  server.registerTool(
    'list_questions',
    {
      title: 'List practice questions',
      description: `Reads the practice questions of one Learning language, by set, up to ${MAX_QUESTIONS_PER_LIST} at a time, with the user's own answer (myAnswer), the suggested answer, the hint words, and the answer the user typed last in practice. "sets" lists every set of the language, and "otherLanguages" how many questions the others have. Use it to check the user's answers, help them improve them, or see which sets exist before create_questions.`,
      inputSchema: z.object({
        language: readLanguageField,
        set: z.string().min(1).optional().describe('Set name, ignoring case. Leave it out for every set.'),
        search: z.string().min(1).optional().describe('Text in the question, its translation or the answers, ignoring case and accents.'),
        tag: z.string().min(1).optional(),
        limit: z.number().int().min(1).max(MAX_QUESTIONS_PER_LIST).optional().describe(`Defaults to ${MAX_QUESTIONS_PER_LIST}.`),
        offset: z.number().int().min(0).optional(),
      }),
      annotations: look,
    },
    (params) => run('list_questions', params),
  )

  server.registerTool(
    'create_questions',
    {
      title: 'Add practice questions',
      description: `Adds up to ${MAX_QUESTIONS_PER_CALL} questions in one Learning language to a set of that language. The user practises them by typing an answer and comparing it with their own answer and the suggested one. Each question is tagged "ai". A question already in the set is skipped and listed under "skipped".`,
      inputSchema: withoutOldNames(
        z.object({
          language: languageField,
          set: z.string().min(1).max(MAX_SET_NAME).describe('Set name, e.g. "Arbeit". A new name starts a new set.'),
          questions: z.array(newQuestion).min(1).max(MAX_QUESTIONS_PER_CALL),
        }),
        [{ list: 'questions', renames: { english: 'meaning' } }],
        { language: true },
      ),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('create_questions', params),
  )

  server.registerTool(
    'list_grammar_topics',
    {
      title: 'List grammar topics',
      description:
        'Lists the grammar topics of one Learning language with their level, section and number of exercises, and how many topics the other languages have. Call it before add_grammar to add to an existing topic.',
      inputSchema: z.object({ language: readLanguageField }),
      annotations: look,
    },
    (params) => run('list_grammar_topics', params),
  )

  server.registerTool(
    'read_grammar_topic',
    {
      title: 'Read a grammar topic',
      description:
        'Returns one grammar topic with its rule, examples and every exercise, and for each exercise how often the user got it right and wrong. ' +
        'Use it to explain the topic, quiz the user, see what they get wrong, or avoid sending exercises it already has.',
      inputSchema: z.object({
        topic: z.string().min(1).describe('Title, English name or id from list_grammar_topics, e.g. "Dativ". A title used in several languages needs the id.'),
      }),
      annotations: look,
    },
    (params) => run('read_grammar_topic', params),
  )

  server.registerTool(
    'add_grammar',
    {
      title: 'Add grammar',
      description: `Adds up to ${MAX_GRAMMAR_EXERCISES_PER_CALL} exercises and ${MAX_GRAMMAR_EXAMPLES_PER_CALL} examples to a grammar topic of one Learning language, found by title or id. A new title starts a new topic in that language with the rule you give. An existing topic keeps its title and rule. An exercise the topic already has is skipped and listed under "skipped".`,
      inputSchema: withoutOldNames(
        z.object({
          language: languageField,
          topic: z.string().min(1).max(MAX_GRAMMAR_TEXT).describe('Title or id from list_grammar_topics, e.g. "Dativ". A new title, in the Learning language, starts a new topic.'),
          english: z.string().max(MAX_GRAMMAR_TEXT).optional().describe('For a new topic: its English name, e.g. "The dative case".'),
          group: z.string().max(60).optional().describe('For a new topic: its section, e.g. "Cases" or "Verbs".'),
          level: storyLevel.optional().describe('For a new topic: its CEFR level.'),
          summary: z.string().max(MAX_GRAMMAR_TEXT).optional().describe('For a new topic: one line under the title, in the Meaning language.'),
          rule: z
            .string()
            .max(MAX_RULE_CHARS)
            .optional()
            .describe(
              'For a new topic: the explanation in plain text, in the Meaning language. A blank line starts a paragraph; "- " lines make a list; "| a | b |" lines a table, with "|---|---|" under the header; **bold**.',
            ),
          examples: z
            .array(
              z.object({
                text: z.string().min(1).max(MAX_GRAMMAR_TEXT).describe('An example in the Learning language.'),
                meaning: z.string().max(MAX_GRAMMAR_TEXT).optional().describe('Its translation into the Meaning language.'),
              }),
            )
            .max(MAX_GRAMMAR_EXAMPLES_PER_CALL)
            .optional(),
          exercises: z.array(grammarExercise).max(MAX_GRAMMAR_EXERCISES_PER_CALL).optional(),
        }),
        [
          { list: 'examples', renames: { de: 'text', en: 'meaning' } },
          { list: 'exercises', renames: { en: 'meaning' } },
        ],
        { language: true },
      ),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('add_grammar', params),
  )

  server.registerTool(
    'list_docs',
    {
      title: 'List docs',
      description: 'Lists the folders on the Docs page and the docs that match, without their text. Docs are general reading the user saved, not study material. Call read_doc for a doc\'s text.',
      inputSchema: z.object({
        folder: z.string().min(1).optional().describe('Folder path, e.g. "Recipes/Italian". Docs in the folders inside it count too. Leave it out for every doc.'),
        search: z.string().min(1).optional().describe('Text to find in the title, tags or text, ignoring case.'),
        tag: z.string().min(1).optional(),
        limit: z.number().int().min(1).max(MAX_DOCS_PER_LIST).optional().describe(`Defaults to ${MAX_DOCS_PER_LIST}.`),
        offset: z.number().int().min(0).optional(),
      }),
      annotations: look,
    },
    (params) => run('list_docs', params),
  )

  server.registerTool(
    'read_doc',
    {
      title: 'Read a doc',
      description: 'Returns one doc with its Markdown text. Only read a doc the user asked about.',
      inputSchema: z.object({
        doc: z.string().min(1).describe('Doc id from list_docs, or its exact title.'),
      }),
      annotations: look,
    },
    (params) => run('read_doc', params),
  )

  server.registerTool(
    'create_doc',
    {
      title: 'Save a doc',
      description: 'Saves Markdown text on the Docs page, shown like a README. It is marked "To read" and tagged "ai". Saving the same text in the same folder again adds nothing. Existing docs cannot be changed.',
      inputSchema: z.object({
        title: z.string().min(1).max(MAX_DOC_TITLE).optional().describe('Leave it out to use the first heading of the text.'),
        body: z.string().min(1).max(MAX_DOC_CHARS).describe('The text in GitHub-style Markdown: headings, lists, tables, task lists, code blocks, links and web images. Raw HTML is not shown.'),
        folder: z.string().min(1).optional().describe('Folder path, e.g. "Recipes/Italian". Folders that are missing are made. Leave it out for the top level.'),
        tags: z.array(z.string()).optional().describe('Extra tags. The tag "ai" is always added.'),
      }),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => change('create_doc', params),
  )

  server.registerTool(
    'list_tasks',
    {
      title: 'List tasks',
      description: `Lists the tasks on the Lernzeit board by column (backlog, todo, doing, done) in board order, up to ${MAX_TASKS_PER_LIST} at a time, with their description, priority, due date and topic.`,
      inputSchema: z.object({
        status: z.enum(['backlog', 'todo', 'doing', 'done']).optional().describe('Only this column. Leave it out for every column.'),
        topic: topicField.optional(),
        limit: z.number().int().min(1).max(MAX_TASKS_PER_LIST).optional().describe(`Defaults to ${MAX_TASKS_PER_LIST}.`),
        offset: z.number().int().min(0).optional(),
      }),
      annotations: look,
    },
    (params) => run('list_tasks', params),
  )

  server.registerTool(
    'create_task',
    {
      title: 'Add a task',
      description: 'Adds a task to the Lernzeit board.',
      inputSchema: z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        priority: z.enum(['high', 'medium', 'low']).optional().describe('Defaults to medium.'),
        status: z.enum(['backlog', 'todo', 'doing', 'done']).optional().describe('Board column. Defaults to todo.'),
        dueDate: z.iso.date().optional().describe('YYYY-MM-DD'),
        topic: topicField.optional(),
      }),
      annotations: add,
    },
    (params) => run('create_task', params),
  )

  server.registerTool(
    'get_study_time',
    {
      title: 'Get study time',
      description: `Reads how much the user studied, per day and topic, against their daily goals, as History shows it: totals per topic with the days the goal was met, every day of the stretch, and the minutes by source (timer, flashcards, reading, questions, grammar). Defaults to the last 7 days up to today; at most ${MAX_STUDY_DAYS} days at once.`,
      inputSchema: z.object({
        from: z.iso.date().optional().describe('First day, YYYY-MM-DD. Defaults to six days before to.'),
        to: z.iso.date().optional().describe("Last day, YYYY-MM-DD. Defaults to today in the user's time zone."),
        topic: topicField.optional().describe('Only this topic. Leave it out for every topic.'),
      }),
      annotations: look,
    },
    (params) => run('get_study_time', params),
  )

  server.registerTool(
    'log_study_time',
    {
      title: 'Log study time',
      description: 'Saves study time done away from the timer. It counts toward the topic\'s daily goal and shows in History.',
      inputSchema: z.object({
        topic: topicField,
        minutes: z.number().positive().max(MAX_STUDY_MINUTES),
        start: z.iso
          .datetime({ local: true })
          .optional()
          .describe('When the study started, in the user\'s local time: YYYY-MM-DDTHH:MM. Defaults to `minutes` before now.'),
        note: z.string().max(200).optional().describe('What was studied, in one line.'),
      }),
      annotations: add,
    },
    (params) => run('log_study_time', params),
  )

  // Sentences are the User's own Progress (docs/adr/0002), so every role runs these.
  server.registerTool(
    'list_sentences',
    {
      title: 'List saved sentences',
      description: `Lists the sentences of one Learning language the user saved to remember, newest first, up to ${MAX_SENTENCES_PER_LIST} at a time, without their notes: the text, translation, source, dates and how often the user has seen each. "total" says how many match; pass offset for the next page. "otherLanguages" says how many the other languages have. Call read_sentence for the notes.`,
      inputSchema: z.object({
        language: readLanguageField,
        search: z.string().min(1).optional().describe('Text in the sentence, translation, source or base form of a word, ignoring case and accents, so "geben" also finds "gibst".'),
        limit: z.number().int().min(1).max(MAX_SENTENCES_PER_LIST).optional().describe(`Defaults to ${MAX_SENTENCES_PER_LIST}.`),
        offset: z.number().int().min(0).optional().describe('Sentences to skip, for the next page. Defaults to 0.'),
      }),
      annotations: look,
    },
    (params) => run('list_sentences', params),
  )

  server.registerTool(
    'read_sentence',
    {
      title: 'Read a saved sentence',
      description:
        'Returns one saved sentence with every field: its grammar points and the note on each word. Grammar topic links come back as id and title. ' +
        'It has no flashcard links: use list_cards with search to find the cards for its words.',
      inputSchema: z.object({
        sentence: z.string().min(1).describe('The sentence id from list_sentences, or its text.'),
      }),
      annotations: look,
    },
    (params) => run('read_sentence', params),
  )

  server.registerTool(
    'create_sentences',
    {
      title: 'Save sentences',
      description: CREATE_SENTENCES_DESCRIPTION,
      inputSchema: withoutOldNames(
        z.object({
          language: languageField,
          sentences: z.array(newSentence).min(1).max(MAX_SENTENCES_PER_CALL),
        }),
        [{ list: 'sentences', renames: SENTENCE_RENAMES }],
        { language: true },
      ),
      annotations: { ...add, idempotentHint: true },
    },
    (params) => run('create_sentences', params),
  )

  server.registerTool(
    'update_sentence',
    {
      title: 'Change a saved sentence',
      description:
        'Rewrites one saved sentence when the user asks to change it. Send the whole sentence, written as for create_sentences: every field is replaced, so read_sentence first and keep what should stay. ' +
        'There are no partial edits. How often the user has seen it is kept, and so is its Learning language, which cannot change. If the new text is another saved sentence of the language, nothing changes and the error names that one. Returns the sentence as read_sentence does.',
      inputSchema: withoutOldNames(
        z.object({
          sentence: z.string().min(1).describe('The sentence to change: its id from list_sentences, or its text as it is now.'),
          language: languageField.optional().describe('Its Learning language, as read_sentence gives it. A different one is refused: a sentence keeps its language.'),
          ...newSentence.shape,
        }),
        [{ renames: SENTENCE_RENAMES }],
        { language: false },
      ),
      annotations: destroy,
    },
    (params) => run('update_sentence', params),
  )

  server.registerTool(
    'delete_sentences',
    {
      title: 'Delete saved sentences',
      description:
        `Deletes up to ${MAX_SENTENCES_PER_LIST} of the user's saved sentences, and their seen counts with them. This cannot be undone, so name the sentences back to the user and ask first. ` +
        'Sentences that match nothing are listed under "notFound".',
      inputSchema: z.object({
        sentences: z.array(z.string().min(1)).min(1).max(MAX_SENTENCES_PER_LIST).describe('Each a sentence id from list_sentences, or its text.'),
      }),
      annotations: destroy,
    },
    (params) => run('delete_sentences', params),
  )
}
