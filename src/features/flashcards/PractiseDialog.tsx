import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import clsx from 'clsx'
import { Check } from 'lucide-react'
import { Dialog } from '@/components/ui/Dialog'
import { Button } from '@/components/ui/Button'
import { KeepLanguage } from '@/app/learningLanguage'
import { useReviews, useLanguage } from '@/data/hooks'
import type { Deck, Direction } from '@lernzeit/core/types'
import { ALL_DIRECTIONS, planHref, roundSizes } from '@lernzeit/core/practice'
import { directionLabel } from '@lernzeit/core/srs'
import { count } from '@lernzeit/core/text'
import { Segmented } from '@/components/ui/form'

type Length = '20' | '50' | 'all'

/** Extra practice: cards of a deck, or of every deck when `deck` is undefined, due or not, in the practice directions and the length you pick. The round is in the Learning language this opened in. */
export function PractiseDialog({ deck, open, onClose }: { deck?: Deck; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={`Extra practice: ${deck?.name ?? 'all decks'}`} description="More questions, also about words that are not due today." size="sm">
      {open && (
        <KeepLanguage>
          <PractiseForm deck={deck} onClose={onClose} />
        </KeepLanguage>
      )}
    </Dialog>
  )
}

function PractiseForm({ deck, onClose }: { deck?: Deck; onClose: () => void }) {
  const navigate = useNavigate()
  const reviews = useReviews()
  const language = useLanguage()
  const [ticked, setTicked] = useState<ReadonlySet<Direction>>(() => new Set(ALL_DIRECTIONS))

  // Cards per direction. A direction no card practises is left out.
  const counts = useMemo(() => {
    const map = new Map<Direction, number>()
    for (const r of reviews ?? []) if (!deck || r.deckId === deck.id) map.set(r.direction, (map.get(r.direction) ?? 0) + 1)
    return map
  }, [reviews, deck])
  const available = ALL_DIRECTIONS.filter((d) => counts.has(d))
  const directions = available.filter((d) => ticked.has(d))
  const total = directions.reduce((n, d) => n + (counts.get(d) ?? 0), 0)

  const sizes = roundSizes(total)
  // The length chosen, kept while the ticks change what there is to ask.
  const [chosen, setChosen] = useState<Length>('20')
  const size = chosen === 'all' ? total : Math.min(Number(chosen), total)

  const toggle = (d: Direction) =>
    setTicked((set) => {
      const next = new Set(set)
      if (!next.delete(d)) next.add(d)
      return next
    })

  const start = () => {
    navigate(planHref({ deckIds: deck ? [deck.id] : [], directions, scope: 'all', ...(size < total ? { size } : {}) }, available), { state: { language: language.code } })
    onClose()
  }

  if (!reviews) return <div className="h-40" aria-busy="true" />
  if (!available.length) {
    return (
      <div className="flex flex-col gap-4 pb-1">
        <p className="text-body text-muted">{deck ? 'This deck has no cards yet.' : `There are no ${language.name} cards yet.`} Add a card to practise it.</p>
        <Button variant="outline" className="self-end" onClick={onClose}>
          Close
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div role="group" aria-label="Practice directions" className="flex flex-col rounded-row border border-line">
        {available.map((d, i) => {
          const on = ticked.has(d)
          return (
            <button
              key={d}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(d)}
              className={clsx('flex min-h-12 items-center gap-3 px-3.5 py-2 text-left transition-colors hover:bg-soft', i > 0 && 'border-t border-line')}
            >
              <span
                aria-hidden
                className={clsx(
                  'flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors',
                  on ? 'border-accent bg-accent text-on-accent' : 'border-line-strong bg-main',
                )}
              >
                {on && <Check size={13} strokeWidth={2.6} />}
              </span>
              <span className="min-w-0 flex-1 text-body">{directionLabel(d, language)}</span>
              <span className="shrink-0 text-chip text-muted tabular-nums">{counts.get(d)} cards</span>
            </button>
          )
        })}
      </div>
      {sizes.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-body">How many questions?</span>
          <Segmented<Length>
            label="How many questions"
            value={size === total ? 'all' : chosen}
            onChange={setChosen}
            options={sizes.map((n) => (n === total ? { value: 'all', label: `All ${total}` } : { value: n === 20 ? '20' : '50', label: String(n) }))}
          />
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          Cancel
        </Button>
        <Button variant="primary" disabled={!total} onClick={start}>
          {total ? `Start ${count(size, 'question')}` : 'Start'}
        </Button>
      </div>
    </div>
  )
}
