type FieldFacts = Pick<HTMLInputElement, 'type' | 'value' | 'disabled'>

const TEXT_TYPES = ['text', 'search', 'email', 'password', 'url', 'tel', 'number', 'textarea']

/** An empty text field at the top is there to be typed in. One with text is being edited: focus there would open a phone's keyboard over it. */
export function asksForText(field: FieldFacts | null): boolean {
  return !!field && !field.disabled && TEXT_TYPES.includes(field.type) && field.value === ''
}

/**
 * Puts the focus where a dialog that just opened starts: what `data-autofocus` marks, else an empty
 * text field at the top of its body, else the dialog itself, which reads out its title. React's
 * `autoFocus` runs while the dialog is still closed, so it does nothing there, and showModal() alone
 * would pick the Close button.
 */
export function focusOnOpen(dialog: HTMLDialogElement) {
  const marked = dialog.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)')
  const field = dialog.querySelector<HTMLInputElement>('[data-dialog-body] :is(input, textarea, select)')
  const target = marked ?? (asksForText(field) ? field : null) ?? dialog
  target.focus({ preventScroll: target === dialog })
}
