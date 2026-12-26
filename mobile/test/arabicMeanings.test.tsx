/*
 * Arabic meanings on the phone (docs/languages.md, "Arabic meanings"): English has Arabic meanings,
 * shown right to left in Noto Naskh Arabic, about 16% larger, with "؛" between meanings; English
 * inside them stays Geist and keeps its direction. German and French meanings show as before.
 */
import type { LanguageCode } from '@lernzeit/core/languages'
import type { Card, Deck } from '@lernzeit/core/types'
import { render } from '@testing-library/react-native'
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library'
import { StyleSheet, type TextStyle } from 'react-native'
import { createAccountService } from '../src/account'
import { createDeck, saveCard, saveDeck } from '../src/cards/data'
import { Meaning, MeaningRun } from '../src/components/Meaning'
import { Inline, RuleText } from '../src/components/RuleText'
import { KeepLanguage, setLearningLanguage } from '../src/data/learningLanguage'
import type { Services } from '../src/services'
import { createLocalLibrary, type LocalLibrary } from '../src/store/library'
import { setSyncStatus } from '../src/sync/status'
import { fonts, type } from '../src/theme'
import { routes } from './routes'
import { nodeSqliteAdapter } from './store/nodeSqlite'

let mockServices: Services
jest.mock('../src/services', () => ({ createServices: () => mockServices }))

const RLM = '\u200F'
const styleOf = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as TextStyle) ?? {}
const textNode = (text: string) => screen.getByText(text)
/** The line around a part that Inline nests inside it. */
const outerLine = (part: { parent: unknown }) => part.parent as { props: { style?: unknown } }

type HostNode = { type: string; props: { style?: unknown }; children: (HostNode | string)[] | null }
const hostNodes = (tree: unknown): HostNode[] => {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(hostNodes)
  const node = tree as HostNode
  return [node, ...(node.children ?? []).flatMap(hostNodes)]
}

/** All the text shown, in order. */
const shownText = (tree: unknown): string => (typeof tree === 'string' ? tree : Array.isArray(tree) ? tree.map(shownText).join('') : tree ? shownText((tree as HostNode).children ?? []) : '')

beforeEach(() => setSyncStatus({ state: 'idle' }))

describe('Meaning', () => {
  it('in English shows an Arabic meaning with ؛, in Naskh, larger, from the right', async () => {
    await render(
      <KeepLanguage language="en">
        <Meaning text="رحلة; سفر" style={type.body} />
      </KeepLanguage>,
    )
    const arabic = textNode('رحلة؛ سفر')
    expect(styleOf(arabic)).toMatchObject({ fontFamily: fonts.arabic.regular, fontSize: type.body.fontSize * 1.16 })
    const line = screen.getByText(`${RLM}رحلة؛ سفر`)
    expect(styleOf(line)).toMatchObject({ textAlign: 'right', writingDirection: 'rtl', letterSpacing: 0, lineHeight: Math.round(type.body.fontSize * 1.75) })
  })

  it('centres when asked, and matches the weight of the line', async () => {
    await render(
      <KeepLanguage language="en">
        <Meaning text="طفل" style={[type.section, { fontFamily: fonts.medium }]} align="center" />
      </KeepLanguage>,
    )
    expect(styleOf(textNode('طفل'))).toMatchObject({ fontFamily: fonts.arabic.medium, fontSize: type.section.fontSize * 1.16 })
    expect(styleOf(screen.getByText(`${RLM}طفل`)).textAlign).toBe('center')
  })

  it('in German shows an English meaning as it is, left to right', async () => {
    await render(
      <KeepLanguage language="de">
        <Meaning text="trip; journey" style={type.body} />
      </KeepLanguage>,
    )
    // The outer line; Inline nests its one part inside it.
    const line = outerLine(screen.getByText('trip; journey'))
    expect(styleOf(line)).toEqual(type.body)
  })

  it('isolates an Arabic meaning inside a line of English', async () => {
    await render(
      <KeepLanguage language="en">
        <MeaningRun text="رحلة; سفر" style={type.small} />
      </KeepLanguage>,
    )
    expect(screen.getByText('\u2068رحلة؛ سفر\u2069')).toBeTruthy()
    expect(styleOf(textNode('رحلة؛ سفر'))).toMatchObject({ fontFamily: fonts.arabic.medium, fontSize: type.small.fontSize * 1.16 })
  })

  it('keeps English and digits inside it in the line\'s Geist', async () => {
    await render(
      <KeepLanguage language="en">
        <MeaningRun text="الدرس 3" style={type.small} />
      </KeepLanguage>,
    )
    expect(styleOf(textNode('الدرس ')).fontFamily).toBe(fonts.arabic.medium)
    expect(styleOf(textNode('3'))).toEqual({})
  })
})

describe('Inline in Arabic', () => {
  it('keeps bold English in Geist, isolated, and the Arabic around it in Naskh', async () => {
    await render(<Inline text="نستعمل **the** قبل الاسم." style={type.body} />)
    expect(shownText(screen.toJSON())).toContain('\u2066the\u2069')
    const english = textNode('the')
    expect(styleOf(english).fontFamily).toBe(fonts.semibold)
    expect(styleOf(textNode('نستعمل ')).fontFamily).toBe(fonts.arabic.regular)
  })

  it.each([
    ['في السؤال: **Are** you a student?', 'Are you a student?'],
    ['للنفي نضيف not: I am **not** tired.', 'I am not tired.'],
  ])('keeps an English sentence with a bold word in one left-to-right run: %s', async (text, sentence) => {
    await render(<Inline text={text} style={type.body} />)
    // One isolate around the whole sentence: with one per piece, right to left turns their order around.
    expect(shownText(screen.toJSON())).toContain(`\u2066${sentence}\u2069`)
    const bold = screen.getAllByText(/^(Are|not)$/).at(-1)!
    expect(styleOf(bold).fontFamily).toBe(fonts.semibold)
  })

  it('leaves text without Arabic as it was', async () => {
    await render(<Inline text="Use **the** before a noun." style={type.body} />)
    expect(styleOf(textNode('the')).fontFamily).toBe(fonts.semibold)
    expect(styleOf(textNode('Use the before a noun.'))).toEqual(type.body)
  })

  it('in a rule runs a table and its bullets from the right', async () => {
    await render(<RuleText text={'- نقطة أولى\n\n| الضمير | الفعل |\n| --- | --- |\n| I | go |'} />)
    const rows = hostNodes(screen.toJSON()).filter((n) => StyleSheet.flatten(n.props.style as TextStyle)?.flexDirection === 'row-reverse')
    // The list item and the table's two rows.
    expect(rows.length).toBe(3)
  })
})

/** A signed-in phone of an Admin, in `code`, with one deck of that language. */
function phone(code: LanguageCode): { library: LocalLibrary; deck: Deck } {
  const library = createLocalLibrary(nodeSqliteAdapter())
  library.setMeta('account', { email: 'a@b.c', role: 'admin' })
  library.put('kv', { key: 'timeZone', value: 'Europe/Berlin' })
  setLearningLanguage(library, code)
  const tokens = { get: async () => 'tok', set: async () => {}, clear: async () => {} }
  const api = { login: jest.fn(), logout: jest.fn(async () => {}), authStatus: jest.fn(async () => ({ signedIn: true, role: 'admin' as const })) }
  mockServices = { library, account: createAccountService({ library, api, tokens }), engine: undefined }
  return { library, deck: createDeck(library, { name: 'Words', language: code }) }
}

describe('an English card', () => {
  it('shows its Arabic meaning and example translation from the right, in Naskh', async () => {
    const { library, deck } = phone('en')
    const trip = saveCard(library, { deckId: deck.id, type: 'word', german: 'trip', english: 'رحلة; سفر', partOfSpeech: 'noun', exampleDe: 'A short trip.', exampleEn: 'رحلة قصيرة.', tags: [] }, { kind: 'keep' })
    await renderRouter(routes, { initialUrl: `/card/${trip.id}` })
    const meaning = await screen.findByText('رحلة؛ سفر')
    expect(styleOf(meaning).fontFamily).toBe(fonts.arabic.medium)
    expect(styleOf(screen.getByText(`${RLM}رحلة؛ سفر`)).textAlign).toBe('right')
    expect(styleOf(screen.getByText('رحلة قصيرة.')).fontFamily).toBe(fonts.arabic.regular)
  })

  it('puts the meaning at the right end of its row in Cards', async () => {
    const { library, deck } = phone('en')
    saveCard(library, { deckId: deck.id, type: 'word', german: 'child', english: 'طفل', partOfSpeech: 'noun', tags: [] }, { kind: 'keep' })
    await renderRouter(routes, { initialUrl: '/flashcards' })
    const meaning = await screen.findByText(`${RLM}طفل`)
    expect(styleOf(meaning)).toMatchObject({ textAlign: 'right', writingDirection: 'rtl' })
  })

  it('lets its meaning be typed right to left', async () => {
    const { library, deck } = phone('en')
    await renderRouter(routes, { initialUrl: `/card/edit?deckId=${deck.id}` })
    const field = await screen.findByLabelText('Arabic')
    expect(styleOf(field)).toMatchObject({ textAlign: 'right', writingDirection: 'rtl' })
    expect(styleOf(await screen.findByLabelText('English'))).not.toHaveProperty('writingDirection')
    await fireEvent.press(screen.getByRole('button', { name: 'Noun' }))
    await fireEvent.changeText(field, 'رحلة؛ سفر')
    await fireEvent.changeText(screen.getByLabelText('English'), 'trip')
    await fireEvent.press(screen.getByRole('button', { name: 'Save card' }))
    await waitFor(() => expect(library.list<Card>('cards')).toMatchObject([{ german: 'trip', english: 'رحلة; سفر' }]))
  })
})

describe('practice with typing', () => {
  it('takes an Arabic meaning right to left, and shows a wrong one from the right with the whole answer under it', async () => {
    const { library, deck } = phone('en')
    library.put('kv', { key: 'settings', value: { typingMode: true } })
    saveDeck(library, { ...deck, directions: { imageToDe: false, enToDe: false, deToEn: true } })
    saveCard(library, { deckId: deck.id, type: 'word', german: 'trip', english: 'رحلة; سفر', partOfSpeech: 'noun', tags: [] }, { kind: 'keep' })
    await renderRouter(routes, { initialUrl: `/practice?decks=${deck.id}&dirs=deToEn&cards=all` })
    const field = await screen.findByLabelText('Your answer')
    expect(styleOf(field)).toMatchObject({ textAlign: 'right', writingDirection: 'rtl' })
    await fireEvent.changeText(field, 'كتاب')
    await fireEvent.press(screen.getByRole('button', { name: 'Check' }))
    expect(await screen.findByText('Not quite')).toBeTruthy()
    const typed = screen.getByText(new RegExp(`^${RLM}.*ك`))
    expect(styleOf(typed)).toMatchObject({ textAlign: 'right', writingDirection: 'rtl', fontFamily: fonts.arabic.regular })
    // The answer, with its ؛, under what was typed (the card's back shows it too).
    const answers = screen.getAllByText('رحلة؛ سفر')
    expect(answers.map((n) => styleOf(n).fontFamily)).toContain(fonts.arabic.semibold)
  })
})

describe('a German card', () => {
  it('shows its English meaning as before', async () => {
    const { library, deck } = phone('de')
    const hund = saveCard(library, { deckId: deck.id, type: 'word', german: 'Hund', english: 'dog; hound', gender: 'der', tags: [] }, { kind: 'keep' })
    await renderRouter(routes, { initialUrl: `/card/${hund.id}` })
    await screen.findByText('Kind')
    const meaning = outerLine(await screen.findByText('dog; hound'))
    expect(styleOf(meaning)).not.toHaveProperty('writingDirection')
    expect(styleOf(meaning).fontFamily).toBe(fonts.medium)
  })
})
