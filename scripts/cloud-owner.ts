#!/usr/bin/env node
/**
 * `npm run cloud:owner`: makes an email an Admin of the cloud Worker (there is no sign-up page).
 *
 * Asks for the email and the password (twice, hidden), hashes the password here with the Worker's
 * own `hashPassword`, and writes only the hash to D1 through wrangler (see cloud-owner-sql.ts). A
 * new email becomes a new Admin. An existing one keeps its data, becomes an Admin and gets the new
 * password: use it to change a password. That signs only that User's browsers and devices out.
 * The first Admin of a fresh database also gets the German, French and English Starters in the empty
 * Library.
 *
 * For the local database only (`--local`), LERNZEIT_OWNER_EMAIL and LERNZEIT_OWNER_PASSWORD answer
 * instead when both are set, so a test owner for `npm run worker:dev` can be set without typing.
 *
 * Runs with Node's type stripping, outside the Vite build, so it uses only erasable TypeScript and
 * relative imports with extensions.
 */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { MIN_PASSWORD_LENGTH, hashPassword } from '../worker/src/password.ts'
import { emailHash, normalEmail } from '../worker/src/email.ts'
import { cloudOwnerStatements, forgetTriesStatement } from './cloud-owner-sql.ts'
import type { StarterFile } from './starter-sql.ts'
const DATABASE = 'lernzeit'
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const STARTER = join(ROOT, 'public', 'starter', 'german.json')
/** The other Starters a new database gets beside the German one. */
const OTHER_STARTERS = ['french.json', 'english.json'].map((file) => join(ROOT, 'public', 'starter', file))

const USAGE = `Usage: npm run cloud:owner -- [--local]

Makes an email an Admin of the Lernzeit cloud, with a new password. A new
email becomes a new Admin; an existing one keeps its data, becomes an Admin
and is signed out on every browser and device. On a fresh database the first
Admin also puts the German, French and English Starters in the empty Library.

  --local     Write to the local D1 database (.wrangler/) instead of Cloudflare's.
              With it, LERNZEIT_OWNER_EMAIL and LERNZEIT_OWNER_PASSWORD are used
              instead of asking, when both are set.
  -h, --help  Show this help`

/** The email to store: trimmed and lower-case, as the Worker compares it. Throws when it is not an address. */
export function checkEmail(input: string): string {
  const email = normalEmail(input)
  if (email === null) throw new Error(`"${input.trim()}" is not an email address.`)
  return email
}

/** Throws when the password is too short or the two typings differ. */
export function checkPassword(password: string, again: string): void {
  if (password.length < MIN_PASSWORD_LENGTH) throw new Error(`The password needs at least ${MIN_PASSWORD_LENGTH} characters.`)
  if (password !== again) throw new Error('The two passwords do not match.')
}

/**
 * The owner from LERNZEIT_OWNER_EMAIL and LERNZEIT_OWNER_PASSWORD, checked like typed answers, when
 * both are set and the local database is the target. The real cloud's password is only ever typed.
 */
export function ownerFromEnv(env: Record<string, string | undefined>, local: boolean): { email: string; password: string } | undefined {
  const { LERNZEIT_OWNER_EMAIL: email, LERNZEIT_OWNER_PASSWORD: password } = env
  if (!local || !email || !password) return undefined
  checkPassword(password, password)
  return { email: checkEmail(email), password }
}

/** The SQL that makes `email` an Admin with `password`, of which it holds only the hash. */
export async function ownerSql(email: string, password: string, starter: StarterFile, others: StarterFile[]): Promise<string> {
  const stored = await hashPassword(password)
  return [...cloudOwnerStatements(email, stored, Date.now(), crypto.randomUUID(), starter, others), forgetTriesStatement(await emailHash(email))].join(';\n') + ';\n'
}

export function wranglerArgs(file: string, local: boolean): string[] {
  return ['d1', 'execute', DATABASE, local ? '--local' : '--remote', '--file', file]
}

/**
 * Asks questions on the terminal, one line each. A hidden question still reads what is typed but
 * stops readline from echoing it.
 */
function terminal() {
  let muted = false
  const output = new Writable({
    write(chunk, encoding, done) {
      if (!muted) process.stdout.write(chunk, encoding)
      done()
    },
  })
  const rl = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) })
  rl.on('SIGINT', () => {
    process.stdout.write('\n')
    process.exit(130)
  })
  const lines = rl[Symbol.asyncIterator]()
  return {
    async ask(question: string, hidden = false): Promise<string> {
      process.stdout.write(question)
      muted = hidden
      const line = await lines.next()
      muted = false
      if (hidden) process.stdout.write('\n')
      if (line.done) throw new Error('Stopped before every answer was typed.')
      return line.value
    },
    close: () => rl.close(),
  }
}

/** Runs the wrangler installed in this repo with Node, which needs no shell on Windows (as `npx` would). */
export function wrangler(args: string[]): number {
  const bin = join(dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js')
  const result = spawnSync(process.execPath, [bin, ...args], { cwd: ROOT, stdio: 'inherit' })
  if (result.error) throw result.error
  return result.status ?? 1
}

/** Asks for the email and the password, twice, until both pass the checks. */
async function askOwner(): Promise<{ email: string; password: string }> {
  const io = terminal()
  try {
    if (!process.stdin.isTTY) console.warn('This window cannot hide what you type, so the password will show. PowerShell or Windows Terminal can hide it.')
    const email = checkEmail(await io.ask('Email: '))
    for (;;) {
      const password = await io.ask(`Password (at least ${MIN_PASSWORD_LENGTH} characters): `, true)
      const again = await io.ask('Password again: ', true)
      try {
        checkPassword(password, again)
        return { email, password }
      } catch (error) {
        console.error((error as Error).message)
      }
    }
  } finally {
    io.close()
  }
}

async function main(args: string[]): Promise<number> {
  if (args.includes('-h') || args.includes('--help')) {
    console.log(USAGE)
    return 0
  }
  const unknown = args.filter((arg) => arg !== '--local')
  if (unknown.length) {
    console.error(`Unknown option ${unknown[0]}.\n\n${USAGE}`)
    return 1
  }
  const local = args.includes('--local')

  const { email, password } = ownerFromEnv(process.env, local) ?? (await askOwner())

  const starter = JSON.parse(readFileSync(STARTER, 'utf8')) as StarterFile
  const others = OTHER_STARTERS.map((file) => JSON.parse(readFileSync(file, 'utf8')) as StarterFile)
  const dir = mkdtempSync(join(tmpdir(), 'lernzeit-owner-'))
  const file = join(dir, 'owner.sql')
  try {
    writeFileSync(file, await ownerSql(email, password, starter, others), { mode: 0o600 })
    const status = wrangler(wranglerArgs(file, local))
    if (status !== 0) {
      console.error(`wrangler failed (exit ${status}). Nothing was changed if it stopped before running the SQL.`)
      return status
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  console.log(`${email} is an Admin${local ? ' in the local database' : ''}. If they were signed in anywhere, they must sign in again.`)
  return 0
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error: Error) => {
      console.error(error.message)
      process.exitCode = 1
    },
  )
}
