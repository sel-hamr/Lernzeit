import { lazy } from 'react'
import { TextCursorInput } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const recallPlugin = definePlugin({
  id: 'recall',
  group: 'Train',
  label: 'Story recall',
  short: 'Recall',
  icon: TextCursorInput,
  path: '/recall',
  description: 'Fill in the missing words of stories you have read.',
  routes: [
    { path: '/recall', page: lazy(() => import('./RecallPage')) },
    { path: '/recall/:storyId', page: lazy(() => import('./RecallRoundPage')) },
  ],
})
