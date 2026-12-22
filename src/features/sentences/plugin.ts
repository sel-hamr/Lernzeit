import { lazy } from 'react'
import { TextQuote } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const sentencesPlugin = definePlugin({
  id: 'sentences',
  label: 'Sentences',
  short: 'Sentences',
  icon: TextQuote,
  path: '/sentences',
  description: 'Your own sentences, with a note on every word.',
  germanOnly: true,
  routes: [{ path: '/sentences', page: lazy(() => import('./SentencesPage')) }],
})
