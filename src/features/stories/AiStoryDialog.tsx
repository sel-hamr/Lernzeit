import { useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import clsx from 'clsx'
import { Check, ChevronDown, ChevronRight, Copy, ExternalLink, Shuffle, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Dialog } from '@/components/ui/Dialog'
import { Field, Segmented, Select, Textarea } from '@/components/ui/form'
import { useFeedback } from '@/components/ui/feedback'
import { AI_TAG } from '@lernzeit/core/actions'
import { KeepLanguage } from '@/app/learningLanguage'
import { useDecks, useLanguage, useLearningText, useSettings, useStories } from '@/data/hooks'
import { STORY_LEVELS } from '@/data/stories'
import type { StoryLevel } from '@lernzeit/core/types'
import { CLAUDE_ID } from '@/features/settings/ClaudeGroup'
import { DeckPicker } from '@/features/flashcards/DeckPicker'
import { storage } from '@/lib/browser'
import { parseDeckIds } from '@lernzeit/core/deckPick'
import {
  buildStoryPrompt,
  chooseDeckWords,
  chooseStoryWords,
  isPromptWord,
  pickPromptWords,
  practiceCount,
  readStoryForm,
  storyChoices,
  storyFormKey,
  storyWordCount,
  type StoryLength,
} from '@lernzeit/core/storyPrompt'
import { claudeUrl, useClaudeConnection } from '@/features/settings/claudeConnection'
import { featuredThemes, pickTheme, storyThemes, themeOf } from '@lernzeit/core/storyThemes'
import type { LanguageCode } from '@lernzeit/core/languages'
import { ThemeIdeasDialog } from './ThemeIdeasDialog'
import { useVocabulary } from './vocabulary'

const LENGTHS: { value: StoryLength; label: string }[] = [
  { value: 'short', label: 'Short' },
  { value: 'medium', label: 'Medium' },
  { value: 'long', label: 'Long' },
]
/** The chosen deck ids as a JSON list, per Learning language; before several decks could be chosen it held one id. */
const DECKS_KEY = 'lernzeit-ai-story-deck'
/** The level and length chosen last time, as JSON, per Learning language. */
const CHOICES_KEY = 'lernzeit-ai-story-choices'

const newSeed = () => Math.floor(Math.random() * 2 ** 32)

const savedForm = (key: string, code: LanguageCode) => readStoryForm((k) => storage.get(k), key, code) ?? null

function savedChoices(code: LanguageCode): unknown {
  try {
    return JSON.parse(savedForm(CHOICES_KEY, code) ?? 'null')
  } catch {
    return null
  }
}

/**
 * Asks Claude for a story from the words of the decks you choose, or all of
 * them. Claude cannot read cards, so the words go in a prompt you paste there;
 * Claude saves the story with create_story and it syncs here.
 */
export function AiStoryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Write a story with AI" description="Claude writes a story with the words of the decks you choose and saves it to your library." size="lg">
      {open && (
        <KeepLanguage>
          <AiStoryForm onClose={onClose} />
        </KeepLanguage>
      )}
    </Dialog>
  )
}

const ideaClass = (on: boolean) =>
  clsx(
    'h-7 rounded-full border px-2.5 text-chip font-medium transition-colors',
    on ? 'border-sage-border bg-sage text-sage-ink' : 'border-line bg-main text-ink-2 hover:border-line-strong hover:text-ink',
  )

/**
 * Theme ideas under the theme box, and "More themes" for all of them. An idea
 * puts its scene in the box (one idea at a time, and you can still edit it); a
 * second click clears it. An idea picked from the popup shows here too.
 */
function ThemeIdeas({ theme, onChange }: { theme: string; onChange: (theme: string) => void }) {
  const [moreOpen, setMoreOpen] = useState(false)
  const { code } = useLanguage()
  const themes = storyThemes(code)
  const featured = featuredThemes(code)
  const picked = themeOf(theme, code)
  const ideas = picked && !featured.includes(picked) ? [...featured, picked] : featured
  // A random idea other than the current one; it shows among the ideas, picked.
  const surprise = () => {
    const others = themes.filter((t) => t !== picked)
    onChange(others[Math.floor(Math.random() * others.length)].scene)
  }
  return (
    <div role="group" aria-label="Theme ideas" className="flex flex-wrap gap-1.5 pt-1">
      <button type="button" onClick={surprise} className={clsx(ideaClass(false), 'flex items-center gap-1')}>
        <Sparkles size={13} strokeWidth={2} aria-hidden />
        Surprise me
      </button>
      {ideas.map((idea) => (
        <button key={idea.name} type="button" aria-pressed={idea === picked} title={idea.scene} onClick={() => onChange(pickTheme(theme, idea.scene))} className={ideaClass(idea === picked)}>
          {idea.name}
        </button>
      ))}
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setMoreOpen(true)}
        className="flex h-7 items-center gap-0.5 rounded-full px-2 text-chip font-medium text-sage-ink transition-colors hover:bg-sage/60"
      >
        {themes.length - featured.length} more themes
        <ChevronRight size={13} strokeWidth={2} aria-hidden />
      </button>
      <ThemeIdeasDialog open={moreOpen} onClose={() => setMoreOpen(false)} theme={theme} onPick={onChange} />
    </div>
  )
}

/**
 * Whether Claude can save the story here: the apps connected to your cloud library. Without a
 * connection the story never arrives, so that comes first, before you fill in anything.
 */
function ConnectionNote() {
  const connection = useClaudeConnection()
  const link = (text: string) => (
    <Link to={`/settings#${CLAUDE_ID}`} className="font-medium text-accent-ink underline-offset-2 hover:underline">
      {text}
    </Link>
  )
  if (connection === 'none')
    return (
      <p className="rounded-row border border-line bg-soft px-3 py-2 text-small text-ink-2">
        Claude is not connected to your library yet, so it cannot save the story here. {link('Connect Claude')} first; it takes a minute.
      </p>
    )
  if (connection === 'connected')
    return (
      <p className="flex items-center gap-1.5 text-small text-muted">
        <Check size={14} strokeWidth={2.2} className="text-sage-ink" aria-hidden />
        Claude is connected. The story shows up here as soon as it is saved.
      </p>
    )
  return (
    <p className="text-small text-muted">
      Claude saves the story to your library through the Lernzeit connector, and it shows up here after the next sync. {link('Connect Claude')}
    </p>
  )
}

/**
 * The words this story is built around: every word of the decks you picked, or, from all decks, a
 * mix of practice words with a button for another mix.
 */
function PracticeWords({ words, pick, all, onShuffle, canShuffle }: { words: string[]; pick: number; all: boolean; onShuffle: () => void; canShuffle: boolean }) {
  const learning = useLearningText()
  if (!words.length) return null
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-small font-medium text-ink-2">
          {all ? (
            <>
              Your words <span className="font-normal text-muted">· Claude uses all {words.length}</span>
            </>
          ) : (
            <>
              Practice words <span className="font-normal text-muted">· {words.length > pick ? `Claude uses as many as fit, at least ${pick}` : 'Claude uses all of them it can'}</span>
            </>
          )}
        </span>
        {canShuffle && (
          <button type="button" onClick={onShuffle} className="flex items-center gap-1 text-small text-accent-ink transition-colors hover:text-ink">
            <Shuffle size={13} strokeWidth={2} aria-hidden />
            Other words
          </button>
        )}
      </div>
      <p {...learning} className="rounded-row bg-soft px-3 py-2 text-small leading-relaxed text-ink-2">
        {words.join(', ')}
      </p>
    </div>
  )
}

function Step({ n, done, children }: { n: number; done?: boolean; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className={clsx(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-chip font-semibold',
          done ? 'bg-accent text-on-accent' : 'bg-field text-ink-2',
        )}
      >
        {done ? <Check size={13} strokeWidth={2.5} /> : n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2 pt-0.5 text-body">{children}</div>
    </li>
  )
}

function AiStoryForm({ onClose }: { onClose: () => void }) {
  const learning = useLearningText()
  const settings = useSettings()
  const decks = useDecks()
  const { code } = useLanguage()
  const vocabulary = useVocabulary()
  const stories = useStories()
  const navigate = useNavigate()
  const { toast } = useFeedback()
  const [openedAt] = useState(() => Date.now())
  // Last time's decks, level and length in this language; the first time, the highest level you installed.
  const [deckIds, setDeckIds] = useState(() => parseDeckIds(savedForm(DECKS_KEY, code)))
  const [choices, setChoices] = useState(() => storyChoices(savedChoices(code), settings.levels))
  const { level, length } = choices
  const [theme, setTheme] = useState('')
  const [seed, setSeed] = useState(newSeed)
  const [copied, setCopied] = useState(false)
  const [showPrompt, setShowPrompt] = useState(false)

  // Decks deleted since they were chosen drop out; none left means all decks.
  const chosen = useMemo(() => decks.filter((d) => deckIds.includes(d.id)), [decks, deckIds])
  const all = useMemo(() => {
    const ids = new Set(chosen.map((d) => d.id))
    const cards = [...vocabulary.cards.values()].filter((c) => !ids.size || ids.has(c.deckId))
    return pickPromptWords(cards, (id) => vocabulary.knowledge.get(id), code)
  }, [vocabulary, chosen, code])
  // Decks you picked: the story uses every word of them. All decks: a mix of practice words.
  const useAll = chosen.length > 0
  const words = useMemo(() => (useAll ? chooseDeckWords(all) : chooseStoryWords(all, level, seed)), [useAll, all, level, seed])
  const mustUse = useAll ? words.practice.length : 0
  const deckOptions = useMemo(() => {
    const perDeck = new Map<string, number>()
    for (const card of vocabulary.cards.values()) if (isPromptWord(card)) perDeck.set(card.deckId, (perDeck.get(card.deckId) ?? 0) + 1)
    return decks.map((d) => ({ value: d.id, label: d.name, count: perDeck.get(d.id) ?? 0 }))
  }, [vocabulary, decks])
  const prompt = buildStoryPrompt({ language: code, level, length, theme, words })
  // The story Claude saved while this dialog was open.
  const arrived = stories?.find((s) => s.createdAt >= openedAt && s.tags.includes(AI_TAG))

  const choose = (patch: Partial<typeof choices>) => {
    const next = { ...choices, ...patch }
    setChoices(next)
    storage.set(storyFormKey(CHOICES_KEY, code), JSON.stringify(next))
  }

  const pickDecks = (ids: string[]) => {
    setDeckIds(ids)
    storage.set(storyFormKey(DECKS_KEY, code), JSON.stringify(ids))
  }

  const copyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(prompt)
      setCopied(true)
      toast('Prompt copied. Paste it into Claude.')
    } catch {
      toast('Could not copy. Open “See the prompt” and copy it from there.', { tone: 'error' })
    }
  }

  // Opens a new Claude chat with the prompt typed in. It is copied too, in case the chat opens empty
  // (the Claude app, or a signed-out browser); the copy starts first, while this page has focus.
  const openInClaude = () => {
    const copying = navigator.clipboard?.writeText(prompt).catch(() => undefined)
    window.open(claudeUrl(prompt), '_blank', 'noopener')
    setCopied(true)
    void copying?.then(() => toast('Claude is open with the prompt. It is copied too, in case the chat is empty.'))
  }

  return (
    <div className="flex flex-col gap-5 pb-1">
      <ConnectionNote />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Words from" htmlFor="ai-deck" className="sm:col-span-2">
          <DeckPicker id="ai-deck" decks={deckOptions} value={chosen.map((d) => d.id)} onChange={pickDecks} unit="word" />
        </Field>
        <Field label="Level" htmlFor="ai-level">
          <Select id="ai-level" value={level} onChange={(e) => choose({ level: e.target.value as StoryLevel })}>
            {STORY_LEVELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-small font-medium text-ink-2">Length in words</span>
          {/* The level sets how long each length is: a short A1 story has 80 words, a short B1 story 150. All the words of the decks you picked need room, so the story grows for them. */}
          <Segmented label="Length" options={LENGTHS.map((l) => ({ ...l, count: storyWordCount(level, l.value, mustUse) }))} value={length} onChange={(value) => choose({ length: value })} />
        </div>
        <Field label="Theme (optional)" htmlFor="ai-theme" className="sm:col-span-2">
          <Textarea
            id="ai-theme"
            rows={3}
            maxLength={400}
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            placeholder="What the story is about, such as two friends who get lost on a hike"
          />
          <ThemeIdeas theme={theme} onChange={setTheme} />
        </Field>
        <PracticeWords
          words={words.practice}
          pick={practiceCount(level)}
          all={useAll}
          canShuffle={!useAll && (all.learning.length > words.practice.length || all.known.length > words.known.length)}
          onShuffle={() => setSeed(newSeed())}
        />
      </div>

      <ol className="flex flex-col gap-4 border-t border-line pt-5">
        <Step n={1} done={copied}>
          <span>Send the prompt to Claude.</span>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" icon={<ExternalLink size={15} strokeWidth={1.8} />} onClick={openInClaude}>
              Open in Claude
            </Button>
            <Button icon={<Copy size={15} strokeWidth={1.8} />} onClick={() => void copyPrompt()}>
              Copy prompt
            </Button>
            <button
              type="button"
              aria-expanded={showPrompt}
              aria-controls="ai-prompt"
              onClick={() => setShowPrompt((v) => !v)}
              className="flex items-center gap-1 text-small text-accent-ink transition-colors hover:text-ink"
            >
              {showPrompt ? 'Hide the prompt' : 'See the prompt'}
              <ChevronDown size={14} strokeWidth={2} aria-hidden className={clsx('transition-transform', showPrompt && 'rotate-180')} />
            </button>
          </div>
          {/* Under the buttons and as wide as the step, so the prompt reads like a page. */}
          {showPrompt && (
            <Textarea
              id="ai-prompt"
              readOnly
              rows={12}
              value={prompt}
              aria-label="Prompt"
              className="animate-fade-in border-line bg-soft text-small leading-relaxed text-ink-2 [scrollbar-width:thin] focus:bg-main"
            />
          )}
        </Step>
        <Step n={2}>Send it in Claude (paste it first if the chat is empty). Writing the story and its notes takes Claude about a minute.</Step>
        <Step n={3} done={!!arrived}>
          {arrived ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>
                <span {...learning} className="font-medium">
                  {arrived.title}
                </span>{' '}
                is here.
              </span>
              <Button
                variant="primary"
                onClick={() => {
                  onClose()
                  navigate(`/stories/${arrived.id}`)
                }}
              >
                Read it
              </Button>
            </div>
          ) : (
            <span className="text-muted">Claude writes the story and saves it to your library. You see it in this step once it has synced here.</span>
          )}
        </Step>
      </ol>
    </div>
  )
}
