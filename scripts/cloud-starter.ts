#!/usr/bin/env node
/**
 * `npm run cloud:starter -- fr` (or `en`, `de`): adds the French, English or German Starter to the cloud Library,
 * through wrangler as `npm run cloud:owner` does (docs/languages.md, "French and English starters").
 *
 * It adds only records whose id was never in the Library, so it never brings back what an Admin
 * deleted or overwrites what an Admin edited, and running it again changes nothing (see
 * starter-add-sql.ts). A Library with the first version of the file, in two Decks, gets its cards
 * sorted into the Decks by theme, once. Run it only after the Worker, the web app and every phone are updated: an
 * older app must never receive French or English material (docs/languages.md, "Apps that are not
 * updated, and shipping").
 *
 * Runs with Node's type stripping, outside the Vite build, so it uses only erasable TypeScript and
 * relative imports with extensions.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { wrangler, wranglerArgs } from './cloud-owner.ts'
import { addStarterStatements, splitStarterStatements } from './starter-add-sql.ts'
import type { StarterFile } from './starter-sql.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/**
 * The Starter file of each language this script adds. The first German one goes in with
 * `cloud:owner`; here `de` adds what the file got since then.
 */
export const STARTER_FILES: Record<string, string> = { fr: 'french.json', en: 'english.json', de: 'german.json' }

const USAGE = `Usage: npm run cloud:starter -- <fr|en|de> [--local]

Adds the French (fr), English (en) or German (de) Starter to the Lernzeit
cloud Library.
Only records whose id was never in the Library go in: what an Admin deleted
does not come back, what an Admin edited is not overwritten, and running it
again changes nothing. Run it only once every app is updated.

  --local     Write to the local D1 database (.wrangler/) instead of Cloudflare's.
  -h, --help  Show this help`

/** The language and the target from the arguments, or the message to show. */
export function parseArgs(args: string[]): { language: string; local: boolean } | { help: true } | { error: string } {
  if (args.includes('-h') || args.includes('--help')) return { help: true }
  const local = args.includes('--local')
  const rest = args.filter((arg) => arg !== '--local')
  const unknown = rest.find((arg) => !(arg in STARTER_FILES))
  if (unknown) return { error: `Unknown language or option ${unknown}: name fr, en or de.` }
  if (rest.length !== 1) return { error: 'Name one language: fr, en or de.' }
  return { language: rest[0], local }
}

function main(args: string[]): number {
  const parsed = parseArgs(args)
  if ('help' in parsed) {
    console.log(USAGE)
    return 0
  }
  if ('error' in parsed) {
    console.error(`${parsed.error}\n\n${USAGE}`)
    return 1
  }
  const { language, local } = parsed
  const starter = JSON.parse(readFileSync(join(ROOT, 'public', 'starter', STARTER_FILES[language]), 'utf8')) as StarterFile
  const dir = mkdtempSync(join(tmpdir(), 'lernzeit-starter-'))
  const file = join(dir, 'starter.sql')
  try {
    const now = Date.now()
    writeFileSync(file, [...addStarterStatements(starter, now, crypto.randomUUID()), ...splitStarterStatements(starter, now)].join(';\n') + ';\n')
    const status = wrangler(wranglerArgs(file, local))
    if (status !== 0) {
      console.error(`wrangler failed (exit ${status}). Running it again adds only what is still missing.`)
      return status
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(`The ${starter.topic} Starter is in the ${local ? 'local ' : ''}Library: whatever of it was never there was added.`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error((error as Error).message)
    process.exitCode = 1
  }
}
