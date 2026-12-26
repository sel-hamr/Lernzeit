import { lazy } from 'react'
import { Shapes } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const gendersPlugin = definePlugin({
  id: 'genders',
  group: 'Train',
  label: 'Genders',
  short: 'Genders',
  icon: Shapes,
  path: '/genders',
  description: 'Learn der, die, das or le, la by the endings of your own nouns.',
  languages: ['de', 'fr'],
  routes: [
    { path: '/genders', page: lazy(() => import('./GendersPage')) },
  ],
})
