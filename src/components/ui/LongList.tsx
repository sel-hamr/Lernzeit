import { useState, type ReactNode } from 'react'
import { Search } from 'lucide-react'
import { capList, filterByLabel } from '@lernzeit/core/tabs'
import { count } from '@lernzeit/core/text'
import { Button } from './Button'
import { Drawer } from './Drawer'

/** How many items show on the page before the rest go in the drawer. */
const SHOWN = 4

/**
 * A list that stays short on the page: the first few items, and a button that opens all of them in a
 * drawer with a search. A list only one item over the limit shows whole (`capList`).
 */
export function LongList<T>({
  items,
  title,
  noun,
  plural = `${noun}s`,
  labelOf,
  children,
}: {
  items: readonly T[]
  /** The drawer's title. */
  title: string
  /** What one item is, such as "deck". */
  noun: string
  plural?: string
  /** What the search looks in. */
  labelOf: (item: T) => string
  /** Draws the rows, on the page and in the drawer. */
  children: (items: T[]) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const shown = capList(items.length, SHOWN).map((i) => items[i])
  const matches = filterByLabel(
    items.map((item) => ({ label: labelOf(item), item })),
    query,
  ).map((m) => m.item)
  const find = `Find ${/^[aeio]/.test(noun) ? 'an' : 'a'} ${noun}`
  const total = count(items.length, noun, plural)

  return (
    <>
      {children(shown)}
      {shown.length < items.length && (
        <Button
          variant="soft"
          aria-haspopup="dialog"
          onClick={() => {
            setQuery('')
            setOpen(true)
          }}
        >
          Show all {total}
        </Button>
      )}
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title={title}
        description={query.trim() ? `${matches.length} of ${total}` : total}
        toolbar={
          <label className="flex h-(--control-md) items-center gap-2 rounded-img border border-line bg-main px-2.5 text-muted transition-[border-color,box-shadow] hover:border-line-strong focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/15">
            <Search size={15} strokeWidth={1.8} aria-hidden />
            <input
              type="search"
              aria-label={find}
              placeholder={find}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="w-full min-w-0 bg-transparent text-small text-ink outline-none"
            />
          </label>
        }
      >
        {matches.length ? children(matches) : <p className="py-6 text-center text-small text-muted">No {noun} found.</p>}
      </Drawer>
    </>
  )
}
