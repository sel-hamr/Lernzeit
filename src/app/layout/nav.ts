import { menuIds, opensFromMenu, phoneTabIds } from '@lernzeit/core/nav'
import { readPicked } from '@lernzeit/core/picked'
import { readPlan } from '@lernzeit/core/practice'
import type { TopicProgress } from '@lernzeit/core/today'
import { FEATURE_GROUPS, type FeatureGroup, type FeaturePlugin } from '@/app/plugin'

// The selection rule is core's, shared with the Android app; these only map the ids back to plugins.
const byIds = (features: FeaturePlugin[], ids: string[]) => ids.flatMap((id) => features.filter((f) => f.id === id))

/** The phone's bottom bar, in this order. A turned-off feature is left out, not replaced. */
export function phoneTabs(features: FeaturePlugin[]): FeaturePlugin[] {
  return byIds(features, phoneTabIds(features.map((f) => f.id)))
}

/** The phone menu's pages: every enabled page that is not on the bottom bar. */
export function menuItems(features: FeaturePlugin[]): FeaturePlugin[] {
  return byIds(features, menuIds(features.map((f) => f.id)))
}

/** The features under Learn, Train and Plan, for the sidebar and the phone's menu. A group with none is left out. */
export function groupFeatures(features: FeaturePlugin[]): { group: FeatureGroup; items: FeaturePlugin[] }[] {
  return FEATURE_GROUPS.map((group) => ({ group, items: features.filter((f) => f.group === group) })).filter(({ items }) => items.length > 0)
}

/** Whether `pathname` is `path` or a page under it. Today's "/" has no pages under it. */
const isUnder = (pathname: string, path: string) => pathname === path || (path !== '/' && pathname.startsWith(`${path}/`))

const featureAt = (features: FeaturePlugin[], pathname: string) => features.find((f) => isUnder(pathname, f.path))

/** Whether the phone reached this page from its menu, so its Menu button is lit instead of a tab. */
export function isMenuPage(features: FeaturePlugin[], pathname: string): boolean {
  if (isUnder(pathname, '/settings')) return true
  const feature = featureAt(features, pathname)
  return !!feature && opensFromMenu(feature.id)
}

/** Where the router is: what of its location says which page and round shows. */
export interface Place {
  pathname: string
  search?: string
  state?: unknown
}

/** The name of a round that shows no title of its own. The shell gives it to the browser tab and to screen readers. */
export function roundTitle({ pathname, search = '', state }: Place): string | undefined {
  if (pathname === '/flashcards/review') {
    const params = new URLSearchParams(search)
    const due = readPlan(params).scope === 'due' && !params.get('card') && !readPicked(state)
    return due ? 'Review' : 'Flashcard practice'
  }
  if (pathname === '/grammar/review') return 'Grammar review'
  if (/^\/grammar\/[^/]+\/practice$/.test(pathname)) return 'Grammar practice'
  return undefined
}

/** The browser tab's title: "Grammar · Lernzeit". */
export function pageTitle(features: FeaturePlugin[], place: Place): string {
  const { pathname } = place
  const name = roundTitle(place) ?? (isUnder(pathname, '/settings') ? 'Settings' : featureAt(features, pathname)?.label)
  return name ? `${name} · Lernzeit` : 'Lernzeit'
}

/** The topics the sidebar lists: those with a goal today or time today. The others are in Settings and the timer. */
export function sidebarTopics<T extends Pick<TopicProgress, 'goal' | 'done'>>(topics: T[]): T[] {
  return topics.filter(({ goal, done }) => goal > 0 || done > 0)
}

/** Practising flashcards fills the phone screen: its rating buttons take the bottom bar's place. */
export function hidesBottomBar(pathname: string): boolean {
  return pathname.startsWith('/flashcards/review')
}
