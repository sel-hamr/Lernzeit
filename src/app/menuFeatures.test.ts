import { describe, expect, it } from 'vitest'
import { PLUGINS } from './plugins'

const listed = (code: 'de' | 'fr' | 'en') => PLUGINS.filter((p) => !p.languages || p.languages.includes(code)).map((p) => p.id)

describe('features for some Learning languages', () => {
  it('lists Genders for German and French, whose nouns have one, and not for English', () => {
    expect(listed('de')).toContain('genders')
    expect(listed('fr')).toContain('genders')
    expect(listed('en')).not.toContain('genders')
  })
  it('lists every other feature in all languages', () => {
    expect(PLUGINS.filter((p) => p.languages).map((p) => p.id)).toEqual(['genders'])
  })
})
