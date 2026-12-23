/**
 * Writes the review table of a Starter file for the owner to read and approve before
 * `npm run cloud:starter` puts it in the Library (docs/languages.md, "French and English starters").
 *
 *   node scripts/starter-review.ts public/starter/french.json docs/starters/french-review.md
 *
 * Runs with Node's type stripping: erasable TypeScript, relative imports with extensions.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import type { Tense } from '../packages/core/src/types.ts'
import type { StarterFile } from './starter-sql.ts'

// Copied from core (languages.ts, wordCards.ts) to keep this script to type imports, which Node strips.
const NAMES: Record<string, string> = { de: 'German', fr: 'French', en: 'English' }
const TENSES: Record<string, [tense: Tense, name: string][]> = {
  fr: [['present', 'Présent'], ['perfect', 'Passé composé'], ['past', 'Imparfait'], ['future', 'Futur simple']],
  en: [],
}

/** A table cell: one line, with its pipes escaped. */
const cell = (value: unknown) => (value === undefined || value === null ? '' : String(value).replaceAll('|', '\\|').replaceAll('\n', ' '))
const row = (cells: unknown[]) => `| ${cells.map(cell).join(' | ')} |`
const table = (head: string[], rows: unknown[][]) => [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n')

export function reviewTable(starter: StarterFile): string {
  const language = starter.language ?? 'de'
  const name = NAMES[language] ?? language
  const { pack, stories, questions, grammarTopics } = starter
  const words = pack.cards.filter((c) => (c.type ?? 'word') === 'word')
  const verbs = words.filter((c) => c.partOfSpeech === 'verb')
  const sentences = pack.cards.filter((c) => c.type === 'sentence' || c.type === 'cloze')
  const tenses = TENSES[language] ?? []
  const out = [
    `# The ${name} Starter: review`,
    '',
    `Made by \`node scripts/starter-review.ts\` from \`public/starter/${name.toLowerCase()}.json\`. Read it, and approve it before \`npm run cloud:starter -- ${language}\` puts the file in the Library: the script never changes a record that is already there.`,
    '',
    `${pack.decks.length} Decks, ${pack.cards.length} cards (${words.length} words, ${sentences.length} sentences), ${stories.length} stories, ${questions.length} Questions and ${grammarTopics.length} grammar topics, all in ${name}, under the Topic "${starter.topic}".`,
    '',
    '## Words',
    '',
    table(
      ['Id', 'Word', 'Kind', 'Gender', 'Meaning', 'Plural', 'Feminine', 'Verb forms', 'Example', 'Its meaning'],
      words.map((c) => [c.id, c.german, c.partOfSpeech, c.nounGender, c.english, c.plural, c.feminine, c.verbForms, c.exampleDe, c.exampleEn]),
    ),
  ]
  if (tenses.length) {
    out.push('', '## Verbs', '', 'Six forms per tense, for je, tu, il/elle/on, nous, vous, ils/elles. A slash gives both agreements.')
    for (const c of verbs) {
      out.push('', `### ${c.german}`, '', table(['Tense', 'Forms'], tenses.map(([tense, label]) => [label, c.conjugation?.[tense]])))
    }
  }
  out.push(
    '',
    '## Sentences',
    '',
    table(['Id', 'Sentence', 'Meaning'], sentences.map((c) => [c.id, c.german, c.english])),
    '',
    '## Stories',
    '',
    table(['Id', 'Level', 'Title', 'Paragraphs'], stories.map((s) => [s.id, s.level, s.title, s.text.split(/\n\s*\n/).length])),
    '',
    '## Questions',
    '',
    table(['Id', 'Level', 'Set', 'Question', 'Meaning'], questions.map((q) => [q.id, q.level, q.set, q.question, q.english])),
    '',
    '## Grammar topics',
    '',
    table(['Id', 'Level', 'Group', 'Title', 'Meaning', 'Examples', 'Exercises'], grammarTopics.map((t) => [t.id, t.level, t.group, t.title, t.english, t.examples.length, t.exercises.length])),
    '',
  )
  return out.join('\n')
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1].replaceAll('\\', '/').replace(/^(?=[A-Za-z]:)/, '/')}`) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) {
    console.error('Usage: node scripts/starter-review.ts <starter.json> <review.md>')
    process.exit(1)
  }
  writeFileSync(output, reviewTable(JSON.parse(readFileSync(input, 'utf8'))))
  console.log(`Wrote ${output}`)
}
