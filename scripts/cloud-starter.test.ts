import { describe, expect, it } from 'vitest'
import { parseArgs } from './cloud-starter.ts'

describe('cloud:starter', () => {
  // The SQL it runs is tested against the real schema in worker/test/cloudStarter.test.ts.

  it('takes one language, fr, en or de, and --local', () => {
    expect(parseArgs(['fr'])).toEqual({ language: 'fr', local: false })
    expect(parseArgs(['--local', 'en'])).toEqual({ language: 'en', local: true })
    expect(parseArgs(['de', '--local'])).toEqual({ language: 'de', local: true })
    expect(parseArgs(['--help'])).toEqual({ help: true })
  })

  it('refuses no language, two of them, and anything else', () => {
    expect(parseArgs(['es'])).toEqual({ error: expect.stringContaining('es') })
    expect(parseArgs([])).toEqual({ error: expect.stringContaining('Name one language') })
    expect(parseArgs(['fr', 'en'])).toEqual({ error: expect.stringContaining('Name one language') })
    expect(parseArgs(['fr', '--remote'])).toEqual({ error: expect.stringContaining('--remote') })
  })
})
