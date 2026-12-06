import { describe, expect, it } from 'vitest'
import { canEditLibrary, canMakePrivateTopics, offersStarter, type Role } from './roles'

describe('what each app offers', () => {
  const offers = (role: Role | null) => ({ editLibrary: canEditLibrary(role), privateTopics: canMakePrivateTopics(role), starter: offersStarter(role) })

  it('offers an Admin the Library to change and Private topics, but not the starter', () => {
    expect(offers('admin')).toEqual({ editLibrary: true, privateTopics: true, starter: false })
  })

  it('offers a Normal user Private topics only', () => {
    expect(offers('normal')).toEqual({ editLibrary: false, privateTopics: true, starter: false })
  })

  it('offers local-only use, never signed in, its own library and the starter, but no Private topics', () => {
    expect(offers(null)).toEqual({ editLibrary: true, privateTopics: false, starter: true })
  })
})
