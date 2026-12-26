import { storage } from '@/lib/browser'

/** The landing page's own theme and accent, as `theme accent` in this browser. */
export const LOOK_KEY = 'lernzeit-welcome-look'
export type Theme = 'dark' | 'light'

/** `--floor` of welcome.css, for what shows before that stylesheet and outside the page. */
export const FLOOR: Record<Theme, string> = { dark: '#030605', light: '#f6f6f3' }

export const savedTheme = (): Theme => (storage.get(LOOK_KEY)?.startsWith('light') ? 'light' : 'dark')
