import { McpServer } from '@modelcontextprotocol/server'
import { CfWorkerJsonSchemaValidator } from '@modelcontextprotocol/server/validators/cf-worker'
import pkg from '../../package.json' with { type: 'json' }
import type { Role } from '@lernzeit/core/roles'
import type { SignedInUser } from '../auth.ts'
import type { Env } from '../env.ts'
import { registerGuide } from './prompts.ts'
import { registerTools } from './tools.ts'

export const INSTRUCTIONS = `Lernzeit is the user's study app: flashcards for German, daily study goals per topic and a task board.
These tools work on the user's Lernzeit cloud library, and what they change reaches the user's devices on the next sync. The study material (the Library: topics, decks, cards, stories, questions, grammar and docs) is shared by everyone who uses this Lernzeit; the user's answers, tasks, study time and goals are their own Progress, which only they see.
Look before you add: call list_decks before create_cards, and list_topics before naming a topic.
They can read the whole library: cards (list_cards), stories (list_stories, read_story), practice questions with the user's answers (list_questions), grammar topics with their exercises (read_grammar_topic), tasks (list_tasks) and study time against the daily goals (get_study_time). Read before you answer a question about the user's own material.
They add things, and for cards also move (move_cards) and delete (delete_cards), and delete a whole deck (delete_deck). delete_cards and delete_deck remove cards with everyone's progress on them: call them only when the user asks, after naming the cards or the deck and its card count back to them. Card fields cannot be edited.
The Docs page holds general Markdown saved to read: list_docs, read_doc and create_doc. It is not study material, and existing docs cannot be changed.
Sentences are German sentences the user saved to remember, each with a note on every word: their own Progress, which every user can save, whatever their role (list_sentences, read_sentence, create_sentences, update_sentence, delete_sentences). Check the German first, save the corrected sentence, and tell the user what you changed. To change one, update_sentence rewrites it whole. Before delete_sentences, name the sentences back to the user and ask.
The resource lernzeit://guide has the details, including how to write good German cards.`

/** Added for a Normal user, who reads the Library but cannot change it. */
export const NORMAL_USER_INSTRUCTIONS = `This user is a Normal user: they can read the Library but not change it, so the tools that add to or delete from it (create_deck, create_cards, move_cards, delete_cards, delete_deck, create_story, create_questions, add_grammar, create_doc) are refused. Do not call them; offer the material in the chat instead, or suggest asking an Admin to add it. create_task, log_study_time and the Sentence tools (list_sentences, read_sentence, create_sentences, update_sentence, delete_sentences) work, since tasks, study time and Sentences are the user's own.`

/** The server's instructions for a User of `role`. */
export function instructionsFor(role: Role): string {
  return role === 'admin' ? INSTRUCTIONS : `${INSTRUCTIONS}\n${NORMAL_USER_INSTRUCTIONS}`
}

/** One server for one request: the tools read the Library and `user`'s Progress in D1. */
export function buildServer(env: Env, user: SignedInUser): McpServer {
  // workerd has no eval, which the default validator's compiled schemas would need.
  const server = new McpServer(
    { name: 'lernzeit', version: pkg.version },
    { instructions: instructionsFor(user.role), jsonSchemaValidator: new CfWorkerJsonSchemaValidator() },
  )
  registerTools(server, env, user)
  registerGuide(server)
  return server
}
