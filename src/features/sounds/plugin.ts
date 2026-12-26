import { lazy } from 'react'
import { Ear } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const soundsPlugin = definePlugin({
  id: 'sounds',
  group: 'Train',
  label: 'Sounds',
  short: 'Sounds',
  icon: Ear,
  path: '/sounds',
  description: 'Tell apart words that sound almost the same.',
  routes: [
    { path: '/sounds', page: lazy(() => import('./SoundsPage')) },
  ],
})
