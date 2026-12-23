import type { GetPromptResult, McpServer } from '@modelcontextprotocol/server'
import { learningLanguage, type LanguageCode } from '@lernzeit/core/languages'
import * as z from 'zod'
import type { SignedInUser } from '../auth.ts'
import type { Env } from '../env.ts'
import { currentLanguageOf } from '../store.ts'
import { GUIDE, GUIDE_URI, guideFor } from './guide.ts'

/** A prompt is the guide, attached as a resource, followed by the request. `guide` is the whole guide or one language's. */
function withGuide(request: string, guide = GUIDE): GetPromptResult {
  return {
    messages: [
      { role: 'user', content: { type: 'resource', resource: { uri: GUIDE_URI, mimeType: 'text/markdown', text: guide } } },
      { role: 'user', content: { type: 'text', text: request } },
    ],
  }
}

const languageArg = z
  .enum(['de', 'fr', 'en'])
  .optional()
  .describe('The Learning language: de (German), fr (French) or en (English). Default: the one you have open in Lernzeit')

/**
 * The guide as a resource the user can attach, and prompts that start common requests. A prompt for
 * material takes an optional `language`, the User's current one by default; its request names the
 * language and it attaches the guide's common part and that language's section.
 */
export function registerGuide(server: McpServer, env: Env, user: SignedInUser) {
  /** The language a prompt asked for, or the User's current one, with its name and the guide to attach. */
  const languageFor = async (asked: LanguageCode | undefined) => {
    const code = asked ?? (await currentLanguageOf(env.DB, user.id))
    return { code, name: learningLanguage(code).name, guide: guideFor(code) }
  }

  server.registerResource(
    'guide',
    GUIDE_URI,
    {
      title: 'Lernzeit guide',
      description: 'What Lernzeit is, every tool, how to write good material in German, French and English, and what the errors mean.',
      mimeType: 'text/markdown',
    },
    (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: GUIDE }] }),
  )

  server.registerPrompt(
    'make_cards',
    {
      title: 'Make flashcards',
      description: 'Adds a set of cards on a theme to a Lernzeit deck.',
      argsSchema: z.object({
        theme: z.string().describe('What the words are about, e.g. "kitchen" or "at the doctor"'),
        count: z.string().optional().describe('How many cards. Default 10'),
        level: z.string().optional().describe('CEFR level, e.g. A1 or B1. Default A2'),
        deck: z.string().optional().describe('Deck to add them to. Default: a deck named after the theme'),
        language: languageArg,
      }),
    },
    async ({ theme, count = '10', level = 'A2', deck, language }) => {
      const { code, name, guide } = await languageFor(language)
      return withGuide(
        [
          `Make ${count} ${name} flashcards about "${theme}" at level ${level}, following the guide.`,
          deck
            ? `Add them to the ${name} deck "${deck}".`
            : `Add them to a ${name} deck named after the theme; create it with language "${code}" under the ${name} topic if it does not exist.`,
          'Mix nouns, verbs and a few useful phrases. Give each one a short example sentence.',
          'Afterwards, list what was added and what was skipped.',
        ].join('\n'),
        guide,
      )
    },
  )

  server.registerPrompt(
    'write_story',
    {
      title: 'Write a story',
      description: 'Writes a short story at your level and adds it to Lernzeit to read.',
      argsSchema: z.object({
        theme: z.string().describe('What the story is about, e.g. "a day at the market"'),
        level: z.string().optional().describe('CEFR level, e.g. A1 or B1. Default A2'),
        words: z.string().optional().describe('About how many words. Default 150'),
        language: languageArg,
      }),
    },
    async ({ theme, level = 'A2', words = '150', language }) => {
      const { code, name, guide } = await languageFor(language)
      const meaning = learningLanguage(code).meaning.code === 'ar' ? 'simple Modern Standard Arabic' : 'English'
      return withGuide(
        [
          `Write ${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name} story of about ${words} words about "${theme}" at level ${level}, following the guide.`,
          `Give it a ${name} title, three to five paragraphs, and a translation in ${meaning} with the same paragraphs.`,
          'Write teaching notes on the words I need help with, the way create_story asks: full notes on hard words, short notes on simple ones, and none on words that do not need one.',
          `Add it with create_story and language "${code}", then tell me its title, its word count and how many notes were saved.`,
          'Finally, suggest five to eight useful words from the story that I may not know yet, and offer to add them as cards.',
        ].join('\n'),
        guide,
      )
    },
  )

  server.registerPrompt(
    'make_questions',
    {
      title: 'Make practice questions',
      description: 'Adds questions to practise answering, like in the speaking part of an exam.',
      argsSchema: z.object({
        theme: z.string().describe('What the questions are about, e.g. "work" or "at the doctor"'),
        count: z.string().optional().describe('How many questions. Default 10'),
        level: z.string().optional().describe('CEFR level, e.g. A1 or B1. Default A2'),
        language: languageArg,
      }),
    },
    async ({ theme, count = '10', level = 'A2', language }) => {
      const { code, name, guide } = await languageFor(language)
      return withGuide(
        [
          `Make ${count} ${name} questions about "${theme}" at level ${level} that someone could really ask me, following the guide.`,
          `Give each one its meaning and a short suggested answer. Add them with create_questions and language "${code}", in a set named after the theme, in ${name}.`,
          'Afterwards, tell me how many were added, and remind me to write my own answers in Lernzeit.',
        ].join('\n'),
        guide,
      )
    },
  )

  server.registerPrompt(
    'make_grammar',
    {
      title: 'Make grammar exercises',
      description: 'Adds exercises with explanations to a grammar topic, or starts a new topic.',
      argsSchema: z.object({
        topic: z.string().describe('The grammar point, e.g. "Dativ" or "passé composé"'),
        count: z.string().optional().describe('How many exercises. Default 12'),
        level: z.string().optional().describe('CEFR level, e.g. A1 or B1. Default A2'),
        language: languageArg,
      }),
    },
    async ({ topic, count = '12', level = 'A2', language }) => {
      const { code, name, guide } = await languageFor(language)
      return withGuide(
        [
          `Make ${count} ${name} grammar exercises on "${topic}" at level ${level}, following the guide.`,
          `Call list_grammar_topics with language "${code}" first. If a topic fits, add to it with its title; otherwise start a new topic with a short rule, a table where it helps, and three examples.`,
          `Mix the four kinds of exercise, and give every exercise its meaning and a one-sentence why. Add them with add_grammar and language "${code}".`,
          'Afterwards, tell me how many were added, and that they are under Grammar in Lernzeit.',
        ].join('\n'),
        guide,
      )
    },
  )

  server.registerPrompt(
    'plan_tasks',
    {
      title: 'Plan study tasks',
      description: 'Breaks a learning goal into tasks on the Lernzeit board.',
      argsSchema: z.object({
        goal: z.string().describe('What the user wants to reach, e.g. "pass the A2 exam"'),
        until: z.string().optional().describe('Deadline, YYYY-MM-DD'),
        topic: z.string().optional().describe('Topic name, e.g. German'),
      }),
    },
    ({ goal, until, topic }) =>
      withGuide(
        [
          `Help me reach this goal: "${goal}"${until ? ` by ${until}` : ''}.`,
          'Suggest 3 to 7 concrete tasks, each small enough for one or two study sessions. Show me the list first.',
          `When I agree, add them with create_task${topic ? ` under the topic "${topic}"` : ''}, spreading due dates sensibly${until ? ' before the deadline' : ''}. The first task goes to todo, the rest to backlog.`,
        ].join('\n'),
      ),
  )

  server.registerPrompt(
    'save_sentence',
    {
      title: 'Save a sentence',
      description: 'Corrects a German, French or English sentence, explains every word, and saves it to Lernzeit to study.',
      argsSchema: z.object({
        sentence: z.string().describe('The sentence to remember'),
        source: z.string().optional().describe("Where you met it, e.g. \"Dinner at Anna's\""),
      }),
    },
    // No language: Claude tells it from the sentence, so the whole guide goes with it.
    ({ sentence, source }) =>
      withGuide(
        [
          `Save this sentence to Lernzeit: "${sentence}"`,
          source ? `I met it here: ${source}. Save that as its source.` : '',
          'Tell its Learning language (German, French or English) from the sentence, and save it in that language.',
          'Check it first. If something is wrong, save the corrected sentence and tell me what you changed and why.',
          'Write it the way the guide says for its language: a natural translation into its Meaning language, 1 to 3 grammar points, and a note on every word, in sentence order, one per occurrence. Save it with create_sentences.',
          'Afterwards, tell me it was saved and in which language, or that I already had it.',
        ]
          .filter(Boolean)
          .join('\n'),
      ),
  )

  server.registerPrompt(
    'help',
    {
      title: 'What can Lernzeit do?',
      description: 'Explains the Lernzeit tools.',
    },
    () =>
      withGuide(
        'Using the guide, explain in a few short lines what you can do in Lernzeit for me. Then call list_decks and tell me what is in my library, in the language I have open and how much the others hold.',
      ),
  )
}
