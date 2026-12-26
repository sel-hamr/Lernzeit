import type { KeyboardEvent } from 'react'

/** Where an arrow key, Home or End leads in a row of `length` choices, or undefined for any other key. The ends join up. */
export function arrowTarget(key: string, index: number, length: number): number | undefined {
  if (length === 0) return undefined
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return (index + 1) % length
    case 'ArrowLeft':
    case 'ArrowUp':
      return (Math.max(index, 0) - 1 + length) % length
    case 'Home':
      return 0
    case 'End':
      return length - 1
    default:
      return undefined
  }
}

/** For a group of radios or tabs: an arrow key picks and focuses the next one. Only the picked one is in the Tab order. */
export function onArrowPick<T>(e: KeyboardEvent<HTMLElement>, values: readonly T[], value: T, pick: (value: T) => void) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const to = arrowTarget(e.key, values.indexOf(value), values.length)
  if (to === undefined) return
  e.preventDefault()
  e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"], [role="tab"]')[to]?.focus()
  if (values[to] !== value) pick(values[to])
}
