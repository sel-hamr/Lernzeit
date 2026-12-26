// @vitest-environment jsdom
/* Where the keyboard lands: in a dialog that opens, and between the choices of a Segmented. */
import 'fake-indexeddb/auto'
import { act, createElement, useState, type ReactElement } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { renderPage, type Screen } from '@/test/screen'
import { Dialog } from './Dialog'
import { useFeedback } from './feedback'
import { Input, Segmented } from './form'

let screen: Screen | undefined
const show = async (page: ReactElement) => {
  screen = await renderPage(page, { viewer: 'normal' })
}
afterEach(() => screen?.unmount())

/** A page whose Open button opens a dialog around `body`. */
function Opens({ body }: { body: ReactElement }) {
  const [open, setOpen] = useState(false)
  return createElement('div', null, createElement('button', { onClick: () => setOpen(true) }, 'Open'), createElement(Dialog, { open, onClose: () => setOpen(false), title: 'Task' }, body))
}

describe('a dialog that opens', () => {
  it('starts in its empty first field, not on Close', async () => {
    await show(createElement(Opens, { body: createElement(Input, { id: 'name', autoFocus: true }) }))
    await screen!.click('Open')
    expect(document.activeElement?.id).toBe('name')
  })
  it('starts on itself while editing, so nothing covers the form', async () => {
    await show(createElement(Opens, { body: createElement(Input, { id: 'name', defaultValue: 'Homework' }) }))
    await screen!.click('Open')
    expect(document.activeElement?.tagName).toBe('DIALOG')
  })
  it('starts on Cancel when it asks to delete, and on the answer otherwise', async () => {
    const Asks = ({ danger }: { danger: boolean }) => {
      const { confirm } = useFeedback()
      return createElement('button', { onClick: () => void confirm({ title: 'Sure?', confirmLabel: 'Do it', danger }) }, 'Ask')
    }
    await show(createElement(Asks, { danger: true }))
    await screen!.click('Ask')
    expect(document.activeElement?.textContent).toBe('Cancel')
    screen!.unmount()
    await show(createElement(Asks, { danger: false }))
    await screen!.click('Ask')
    expect(document.activeElement?.textContent).toBe('Do it')
  })
})

describe('Segmented', () => {
  const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]
  const Picks = ({ first }: { first: string }) => {
    const [value, setValue] = useState(first)
    return createElement(Segmented, { label: 'Letter', options, value, onChange: setValue })
  }
  const tabs = () => [...screen!.container.querySelectorAll<HTMLElement>('[role="tab"]')]
  const press = (key: string) => act(async () => void document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })))

  it('is one stop for Tab, and the arrow keys pick', async () => {
    await show(createElement(Picks, { first: 'a' }))
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1])
    tabs()[0].focus()
    await press('ArrowRight')
    expect(document.activeElement?.textContent).toBe('B')
    expect(tabs().map((t) => t.getAttribute('aria-selected'))).toEqual(['false', 'true', 'false'])
    await press('End')
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, -1, 0])
  })
  it('can still be reached when nothing is picked', async () => {
    await show(createElement(Picks, { first: '' }))
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1])
  })
})
