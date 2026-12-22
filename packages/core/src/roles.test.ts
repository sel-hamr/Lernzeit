import { describe, expect, it } from 'vitest'
import { canEditLibrary, canMakePrivateTopics, type Role } from './roles'

describe('what each app offers', () => {
  const offers = (role: Role | null) => ({ editLibrary: canEditLibrary(role), privateTopics: canMakePrivateTopics(role) })

  it('offers an Admin the Library to change and Private topics', () => {
    expect(offers('admin')).toEqual({ editLibrary: true, privateTopics: true })
  })

  it('offers a Normal user Private topics only', () => {
    expect(offers('normal')).toEqual({ editLibrary: false, privateTopics: true })
  })

  it('offers local-only use, never signed in, its own library, but no Private topics', () => {
    expect(offers(null)).toEqual({ editLibrary: true, privateTopics: false })
  })
})
