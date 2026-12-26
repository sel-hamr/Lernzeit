import { lazy } from 'react'
import { Mic } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const speakPlugin = definePlugin({
  id: 'speak',
  group: 'Train',
  label: 'Speak',
  short: 'Speak',
  icon: Mic,
  path: '/speak',
  description: 'Say one answer three times, each time in less time.',
  routes: [
    { path: '/speak', page: lazy(() => import('./SpeakPage')) },
  ],
})
