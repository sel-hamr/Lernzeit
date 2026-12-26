import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation } from 'react-router'
import clsx from 'clsx'
import { ChevronRight, Menu, Plus, Search, Settings } from 'lucide-react'
import { Logo, LogoMark } from '@/components/Logo'
import { Dot, GroupLabel } from '@/components/ui/primitives'
import { Dialog } from '@/components/ui/Dialog'
import { useLanguage, useRecentPracticeDays, useToday } from '@/data/hooks'
import { useTodayProgress } from '@/data/progress'
import { formatPracticeDay, wordCount } from '@lernzeit/core/practiceDays'
import { formatHM } from '@lernzeit/core/time'
import { useMediaQuery } from '@/lib/browser'
import { useUI } from '@/app/ui'
import { useCanEditLibrary } from '@/app/libraryAccess'
import { useFeatures, useMenuFeatures } from '@/app/plugins'
import type { FeaturePlugin } from '@/app/plugin'
import { SearchBox } from './Search'
import { SidebarVoiceSelect } from './VoiceSelect'
import { SyncRow } from './SyncRow'
import { LEVEL_DOT, useSyncIndicator } from './syncState'
import { PhoneMenu } from './PhoneMenu'
import { groupFeatures, hidesBottomBar, isMenuPage, phoneTabs, roundTitle, sidebarTopics } from './nav'

/** "1:10 / 2:30 h", or "0:20 h" where there is no goal. */
function TimeOfGoal({ done, goal }: { done: number; goal: number }) {
  return (
    <span className="shrink-0 text-chip text-muted tabular-nums">
      {formatHM(done)}
      {goal > 0 && ` / ${formatHM(goal)}`} h
    </span>
  )
}

function GoalsToday() {
  const progress = useTodayProgress()
  const topics = sidebarTopics(progress.topics)
  return (
    <div className="flex flex-col gap-2 px-2.5">
      {progress.goalCount > 0 && <GroupLabel aside={`${progress.goalsHit} of ${progress.goalCount} done`}>Goals today</GroupLabel>}
      {topics.map(({ topic, goal, done }) => (
        <div key={topic.id} className="flex items-center gap-2.5 text-small">
          <Dot color={topic.color} />
          <span className="min-w-0 flex-1 truncate">{topic.name}</span>
          <TimeOfGoal done={done} goal={goal} />
        </div>
      ))}
      {/* Lined up with the topic names; counts all of today's time, also on topics without a goal. */}
      <div className={clsx('flex items-center gap-2.5 text-small', topics.length > 0 && 'pl-4.5')}>
        <span className="flex-1">Worked today</span>
        <TimeOfGoal done={progress.totalDone} goal={progress.totalGoal} />
      </div>
    </div>
  )
}

/** How many days the sidebar lists before the rest go behind "All practice days". */
const SIDEBAR_DAYS = 5

/** The words practised each day, newest first; each opens its day's page. */
function PracticeDaysList() {
  const days = useRecentPracticeDays(SIDEBAR_DAYS)
  const language = useLanguage()
  const today = useToday()
  const { pathname } = useLocation()
  const open = pathname.startsWith('/flashcards/days/') ? pathname.slice('/flashcards/days/'.length) : ''
  return (
    <div className="flex flex-col gap-2 px-2.5">
      <GroupLabel>Practice days</GroupLabel>
      {days?.length === 0 && <span className="text-chip text-pretty text-muted">The {language.name} words you practise show up here, grouped by day.</span>}
      {days?.map((d) => (
        <Link key={d.day} to={`/flashcards/days/${d.day}`} aria-current={open === d.day ? 'page' : undefined} className="group flex min-w-0 items-center gap-2.5">
          <span aria-hidden className={clsx('inline-block size-2 shrink-0 rounded-full', d.day === today ? 'bg-sage-dot' : 'bg-line-strong')} />
          <span className={clsx('min-w-0 flex-1 truncate text-small group-hover:underline', open === d.day && 'font-semibold')}>{formatPracticeDay(d.day, today)}</span>
          <span className="shrink-0 text-chip text-muted tabular-nums">{wordCount(d.cardIds.length)}</span>
        </Link>
      ))}
      {!!days?.length && (
        <Link to="/flashcards/days" className="group flex items-center gap-1 self-start text-small text-muted transition-colors hover:text-ink">
          All practice days
          <ChevronRight size={14} strokeWidth={1.8} aria-hidden className="transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  )
}

const sidebarLinkClass = ({ isActive }: { isActive: boolean }) =>
  clsx(
    'flex h-7.5 items-center gap-2.5 rounded-img px-2.5 text-small transition-colors pointer-coarse:h-10',
    isActive ? 'bg-track font-medium text-ink' : 'text-ink-2 hover:bg-track/60 hover:text-ink',
  )

function SidebarLink({ feature: { path, label, icon: Icon, badge: Badge } }: { feature: FeaturePlugin }) {
  return (
    <NavLink to={path} end={path === '/'} className={sidebarLinkClass}>
      <Icon size={16} strokeWidth={1.7} aria-hidden />
      <span className="flex-1">{label}</span>
      {Badge && <Badge />}
    </NavLink>
  )
}

function Sidebar() {
  const { pathname } = useLocation()
  const { openQuickAdd } = useUI()
  const canEdit = useCanEditLibrary()
  const features = useMenuFeatures()
  const onFlashcards = pathname.startsWith('/flashcards')
  // Phones hide the sidebar, and a round rates a card every few seconds: neither should read the review logs again each time.
  const wide = useMediaQuery('(min-width: 768px)')
  const listsPracticeDays = wide && pathname !== '/flashcards/review'
  // On a short window the page you are on can be below the fold of the menu, also once the rows under it have loaded.
  const menu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu.current) return
    const observer = new ResizeObserver(([{ target }]) => target.querySelector('nav [aria-current="page"]')?.scrollIntoView({ block: 'nearest' }))
    observer.observe(menu.current)
    return () => observer.disconnect()
  }, [pathname])
  return (
    // Above the page, for the search results. Only the middle scrolls: search, Settings and the sync status stay in view.
    <aside className="sticky top-0 z-30 hidden h-dvh w-58 shrink-0 flex-col px-2.5 py-3 md:flex">
      <div className="flex items-center justify-between gap-2 pb-4">
        <Link to="/" aria-label="Lernzeit home" className="rounded-img">
          <Logo />
        </Link>
        {/* On desktop the quick add lives here, so no floating button covers the page. */}
        {canEdit && (
          <button
            type="button"
            onClick={openQuickAdd}
            aria-label="Quick add card"
            title="Quick add card"
            className="touch-target flex size-7 items-center justify-center rounded-img border border-line bg-main text-ink-2 shadow-nav transition-[border-color,color] hover:border-line-strong hover:text-ink"
          >
            <Plus size={15} strokeWidth={1.9} />
          </button>
        )}
      </div>
      <SearchBox />
      <div ref={menu} className="-mx-2.5 mt-1 flex min-h-0 flex-1 flex-col gap-4 scroll-fade px-2.5">
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {features.filter((f) => !f.group).map((f) => <SidebarLink key={f.id} feature={f} />)}
          {groupFeatures(features).map(({ group, items }) => (
            <div key={group} role="group" aria-label={group} className="flex flex-col gap-0.5 pt-3">
              <div aria-hidden className="px-2.5 pb-1 text-chip text-muted">
                {group}
              </div>
              {items.map((f) => (
                <SidebarLink key={f.id} feature={f} />
              ))}
            </div>
          ))}
        </nav>
        {!onFlashcards ? <GoalsToday /> : listsPracticeDays && <PracticeDaysList />}
      </div>
      <div className="flex flex-col gap-0.5 border-t border-line pt-2">
        <SidebarVoiceSelect />
        <SyncRow />
        <NavLink to="/settings" className={sidebarLinkClass}>
          <Settings size={16} strokeWidth={1.7} aria-hidden />
          <span className="flex-1">Settings</span>
        </NavLink>
      </div>
    </aside>
  )
}

function MobileHeader() {
  const [searchOpen, setSearchOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const sync = useSyncIndicator()
  const features = useFeatures()
  const onMenuPage = isMenuPage(features, useLocation().pathname)
  // The dot shows sync while it needs a look.
  const syncNeedsLook = sync.level !== 'ok' && !sync.passing
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-sidebar/90 px-4 backdrop-blur-md md:hidden">
      <Link to="/" className="flex items-center gap-2" aria-label="Lernzeit home">
        <LogoMark size={24} />
        <span className="text-[18px] font-semibold tracking-[-0.01em]">Lernzeit</span>
      </Link>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="Search cards, tasks and docs"
          onClick={() => setSearchOpen(true)}
          className="flex size-10 items-center justify-center rounded-full text-ink-2 hover:bg-field"
        >
          <Search size={19} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          aria-label={syncNeedsLook ? `Menu, Sync: ${sync.label}` : 'Menu'}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          // The page you are on is in the menu, not on the bottom bar.
          aria-current={onMenuPage || undefined}
          onClick={() => setMenuOpen(true)}
          className={clsx('relative flex size-10 items-center justify-center rounded-full', onMenuPage ? 'bg-main text-ink shadow-nav ring-1 ring-line' : 'text-ink-2 hover:bg-field')}
        >
          <Menu size={20} strokeWidth={onMenuPage ? 1.9 : 1.7} />
          {syncNeedsLook && <span className={clsx('absolute top-2 right-2 size-2 rounded-full ring-2 ring-sidebar', LEVEL_DOT[sync.level])} />}
        </button>
      </div>
      <Dialog open={searchOpen} onClose={() => setSearchOpen(false)} title="Search">
        <SearchBox inline autoFocus onDone={() => setSearchOpen(false)} />
      </Dialog>
      <PhoneMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  )
}

function BottomNav() {
  const tabs = phoneTabs(useFeatures())
  const { pathname } = useLocation()
  if (hidesBottomBar(pathname)) return null
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-sidebar/95 pb-safe backdrop-blur-md md:hidden"
    >
      {tabs.map(({ id, path, short, icon: Icon }) => (
        <NavLink
          key={id}
          to={path}
          end={path === '/'}
          className={({ isActive }) =>
            clsx('relative flex h-15 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors', isActive ? 'text-ink' : 'text-muted')
          }
        >
          {({ isActive }) => (
            <>
              <span className={clsx('flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive && 'bg-main shadow-nav ring-1 ring-line')}>
                <Icon size={19} strokeWidth={isActive ? 1.9 : 1.7} />
              </span>
              {short}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  )
}

function QuickAddButton() {
  const { openQuickAdd } = useUI()
  const { pathname } = useLocation()
  const canEdit = useCanEditLibrary()
  if (!canEdit) return null
  // Only on Flashcards: on every other page it covered what the page is for.
  if (pathname !== '/flashcards') return null
  return (
    <button
      type="button"
      onClick={openQuickAdd}
      aria-label="Quick add card"
      title="Quick add card"
      className="fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 flex size-12 items-center justify-center rounded-full bg-accent text-on-accent shadow-popup transition-transform hover:scale-105 active:scale-95 md:hidden"
    >
      <Plus size={22} strokeWidth={2} />
    </button>
  )
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation()
  const { pathname } = location
  const main = useRef<HTMLElement>(null)
  const title = roundTitle(location)
  const softPage = pathname.startsWith('/history') || pathname.startsWith('/board')
  // Without the bottom bar the page keeps only a small gap; it reserves room for its own controls.
  const noBottomBar = hidesBottomBar(pathname)
  return (
    <div className="flex min-h-dvh bg-sidebar">
      <a
        href="#main"
        onClick={(e) => {
          // Moves the focus only: a new hash would be a new place in the history.
          e.preventDefault()
          main.current?.focus()
        }}
        className="sr-only rounded-row bg-accent text-small font-medium text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        <main
          ref={main}
          id="main"
          tabIndex={-1}
          className={clsx(
            'min-w-0 flex-1 outline-none border-line px-4 md:border-l md:px-8 md:pt-5 md:pb-10',
            noBottomBar ? 'pt-3 pb-3' : 'pt-5 pb-[calc(96px+env(safe-area-inset-bottom))]',
            softPage ? 'bg-soft' : 'bg-main',
          )}
        >
          {title && <h1 className="sr-only">{title}</h1>}
          <div key={pathname.split('/')[1]} className="mx-auto flex w-full max-w-320 animate-fade-in flex-col gap-5">
            {children}
          </div>
        </main>
      </div>
      <BottomNav />
      <QuickAddButton />
    </div>
  )
}
