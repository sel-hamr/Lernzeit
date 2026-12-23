/* Inline Markdown as grammar rules, notes and meanings use it: **bold** and *italic*. */

export interface InlinePart {
  text: string
  bold?: boolean
  italic?: boolean
}

/**
 * **bold** and *italic*, also inside each other: "*mit den Kinder**n***".
 * Markers that do not pair up leave the text as it is.
 */
export function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  let bold = false
  let italic = false
  let run = ''
  const push = () => {
    if (run) parts.push({ text: run, ...(bold ? { bold } : {}), ...(italic ? { italic } : {}) })
    run = ''
  }
  for (let i = 0; i < text.length; ) {
    if (text.startsWith('**', i)) {
      push()
      bold = !bold
      i += 2
    } else if (text[i] === '*') {
      push()
      italic = !italic
      i += 1
    } else {
      run += text[i++]
    }
  }
  push()
  return bold || italic ? [{ text }] : parts
}
