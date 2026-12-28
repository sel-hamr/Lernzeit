import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronRight } from 'lucide-react'
import { openingOf, syncFailed } from '@lernzeit/core/firstLanguage'
import { LEARNING_LANGUAGES, materialLine, type LanguageCode } from '@lernzeit/core/languages'
import { Logo } from '@/components/Logo'
import { pickFirstLanguage, readFirstLanguageFacts } from '@/data/firstLanguage'
import { db } from '@/db/db'
import { useSyncStatus } from '@/sync/status'

/**
 * Opens the app, or first asks a new User what they want to learn (docs/languages.md, "The first
 * sign-in"). It asks after the first sync, and waits for that only with a User who has not picked or
 * studied here. When the cloud cannot say, the app opens, and the next start asks: whoever is in the
 * app is never taken out of it. `syncs` is false while the first merge is put off.
 */
export function FirstLanguage({ syncs, children }: { syncs: boolean; children: ReactNode }) {
  const facts = useLiveQuery(() => readFirstLanguageFacts(), [])
  const { state, lastSyncedAt } = useSyncStatus()
  const [opened, setOpened] = useState(false)
  const opening = facts && openingOf({ ...facts, synced: lastSyncedAt !== undefined, unreachable: !syncs || syncFailed(state) })
  if (opening === 'app' && !opened) setOpened(true)

  if (opened) return children
  // Reading this browser takes a moment; showing the wait meanwhile would flash it.
  if (!opening) return null
  return opening === 'ask' ? <Question /> : <Waiting />
}

function Waiting() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-main p-6" aria-busy="true">
      <p role="status" className="animate-fade-in text-body text-muted">
        Getting your library ready…
      </p>
    </main>
  )
}

/** The question. It has no Skip and no close: a pick opens the app, and leaving without one asks again next time. */
function Question() {
  const navigate = useNavigate()
  const library = useLiveQuery(async () => {
    const [decks, cards, stories, questions, grammarTopics] = await Promise.all([db.decks.toArray(), db.cards.toArray(), db.stories.toArray(), db.questions.toArray(), db.grammarTopics.toArray()])
    return { decks, cards, stories, questions, grammarTopics }
  }, [])
  // The counts come with the languages, not after them.
  if (!library) return null

  const pick = (code: LanguageCode) => {
    // Today, whatever address was opened.
    void navigate('/', { replace: true })
    void pickFirstLanguage(code)
  }

  return (
    <main className="flex min-h-dvh animate-fade-in flex-col items-center justify-center gap-8 bg-main px-5 py-8">
      <Logo />
      <div className="flex w-full max-w-100 flex-col gap-5">
        <h1 className="text-title font-semibold">What do you want to learn?</h1>
        <ul className="flex flex-col gap-2.5">
          {LEARNING_LANGUAGES.map(({ code, name, meaning }) => {
            const material = materialLine(library, code)
            return (
              <li key={code}>
                <button
                  type="button"
                  aria-label={`${name}: explained in ${meaning.name}, ${material}`}
                  onClick={() => pick(code)}
                  className="flex w-full items-center gap-3 rounded-row border border-line px-5 py-4 text-left transition-colors hover:border-ink hover:bg-field"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-section font-semibold">{name}</span>
                    <span className="text-small text-ink-2">Explained in {meaning.name}</span>
                    <span className="text-small text-muted">{material}</span>
                  </span>
                  <ChevronRight size={18} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
        <p className="text-body text-muted">You can switch any time.</p>
      </div>
    </main>
  )
}
