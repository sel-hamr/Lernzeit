import { describe, expect, it } from 'vitest'
import { hasArabic, meaningParts, meaningRuns, showMeaning, storeMeaning } from './meaning'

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
    expect(meaningParts('a ** b')).toEqual([{ text: 'a ** b', latin: true }])
  })
})

describe('meaningRuns', () => {
  /** What each left-to-right run of English reads, in order. */
  const english = (text: string) => meaningRuns(text).flatMap((run) => (run.latin ? [run.parts.map((p) => p.text).join('')] : []))

  it('keeps an English sentence with a bold word in one run, so it reads left to right', () => {
    expect(meaningRuns('للسؤال نقدم الفعل: **Are** you a student?')).toEqual([
      { parts: [{ text: 'للسؤال نقدم الفعل: ' }] },
      { latin: true, parts: [{ text: 'Are', latin: true, bold: true }, { text: ' you a student?', latin: true }] },
    ])
    expect(meaningRuns('للنفي نضيف **not**: I am **not** tired.')).toEqual([
      { parts: [{ text: 'للنفي نضيف ' }] },
      { latin: true, parts: [{ text: 'not', latin: true, bold: true }] },
      { parts: [{ text: ': ' }] },
      { latin: true, parts: [{ text: 'I am ', latin: true }, { text: 'not', latin: true, bold: true }, { text: ' tired.', latin: true }] },
    ])
  })

  it('keeps commas, arrows, slashes and several sentences inside the run', () => {
    expect(english('الشرط: If it **rains**, we **will stay** at home.')).toEqual(['If it rains, we will stay at home.'])
    expect(english('الجمع: a book → two book**s**.')).toEqual(['a book → two books'])
    expect(english('الماضي: I **didn’t go**. **Did** you **see** it?')).toEqual(['I didn’t go. Did you see it?'])
    expect(english('الملكية: Tom**’s** car, my mother**’s** name')).toEqual(['Tom’s car, my mother’s name'])
  })

  it('ends a run at Arabic, Arabic punctuation and a colon', () => {
    expect(english('النفي: **don’t** أو **doesn’t**')).toEqual(['don’t', 'doesn’t'])
    expect(english('I، you؛ we')).toEqual(['I', 'you', 'we'])
    expect(english('بدون do: **Who lives** here?')).toEqual(['do', 'Who lives here?'])
    expect(english('في الساعة 8:30')).toEqual(['8:30'])
  })

  it('keeps a pair of brackets on one side of the edge', () => {
    expect(english('مثل the book (that) **I bought**')).toEqual(['the book (that) I bought'])
    expect(english('مثل the book (**that**).')).toEqual(['the book (that)'])
    expect(english('الآن: I **am reading** (في هذه اللحظة)')).toEqual(['I am reading'])
    expect(english('مثل works (وليس work)')).toEqual(['works', 'work'])
    expect(english('مثل work (now الآن)')).toEqual(['work', 'now'])
  })

  it('keeps the dash of an ending with it', () => {
    expect(english('نضيف -ing إلى الفعل')).toEqual(['-ing'])
  })

  it('leaves the full stop of an Arabic sentence in the Arabic', () => {
    expect(meaningRuns('مع I نستعمل am.')).toEqual([
      { parts: [{ text: 'مع ' }] },
      { latin: true, parts: [{ text: 'I', latin: true }] },
      { parts: [{ text: ' نستعمل ' }] },
      { latin: true, parts: [{ text: 'am', latin: true }] },
      { parts: [{ text: '.' }] },
    ])
  })
})
