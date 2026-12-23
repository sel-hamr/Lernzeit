import { describe, expect, it } from 'vitest'
import { hasArabic, meaningParts, showMeaning, storeMeaning } from './meaning'

describe('showMeaning', () => {
  it('shows the Arabic semicolon between Arabic meanings', () => {
    expect(showMeaning('رحلة; سفر', 'ar')).toBe('رحلة؛ سفر')
    expect(showMeaning('رحلة ;سفر;مشوار', 'ar')).toBe('رحلة؛ سفر؛ مشوار')
  })

  it('leaves English meanings as they are stored', () => {
    expect(showMeaning('journey; trip', 'en')).toBe('journey; trip')
  })
})

describe('storeMeaning', () => {
  it('stores the Arabic semicolon as "; "', () => {
    expect(storeMeaning('رحلة؛ سفر ؛مشوار', 'ar')).toBe('رحلة; سفر; مشوار')
  })

  it('round-trips with showMeaning', () => {
    expect(showMeaning(storeMeaning('رحلة؛ سفر', 'ar'), 'ar')).toBe('رحلة؛ سفر')
  })

  it('leaves English meanings alone', () => {
    expect(storeMeaning('a؛b', 'en')).toBe('a؛b')
  })
})

describe('hasArabic', () => {
  it('tells Arabic letters from Latin ones', () => {
    expect(hasArabic('كلب')).toBe(true)
    expect(hasArabic('dog, 2019')).toBe(false)
  })
})

describe('meaningParts', () => {
  it('keeps plain Arabic as one part', () => {
    expect(meaningParts('أسكن هنا منذ عام.')).toEqual([{ text: 'أسكن هنا منذ عام.' }])
  })

  it('makes digits a part of their own, so they stay in the English font', () => {
    expect(meaningParts('منذ عام 2019.')).toEqual([{ text: 'منذ عام ' }, { text: '2019', latin: true }, { text: '.' }])
  })

  it('isolates each run of English so it keeps its own direction', () => {
    expect(meaningParts('نختصر I am إلى I’m في الكلام.')).toEqual([
      { text: 'نختصر ' },
      { text: 'I am', latin: true },
      { text: ' إلى ' },
      { text: 'I’m', latin: true },
      { text: ' في الكلام.' },
    ])
  })

  it('makes English in **bold** one bold part, with its punctuation', () => {
    expect(meaningParts('للنفي نضيف **not**: **I am not tired.**')).toEqual([
      { text: 'للنفي نضيف ' },
      { text: 'not', latin: true, bold: true },
      { text: ': ' },
      { text: 'I am not tired.', latin: true, bold: true },
    ])
  })

  it('keeps bold Arabic as Arabic', () => {
    expect(meaningParts('**مهم** جدا')).toEqual([{ text: 'مهم', bold: true }, { text: ' جدا' }])
  })

  it('leaves text with unbalanced stars as written', () => {
    expect(meaningParts('a ** b')).toEqual([{ text: 'a', latin: true }, { text: ' ** ' }, { text: 'b', latin: true }])
  })
})
