import { lazy } from 'react'
import { FileText } from 'lucide-react'
import { definePlugin } from '@/app/plugin'

export const docsPlugin = definePlugin({
  id: 'docs',
  group: 'Plan',
  label: 'Docs',
  short: 'Docs',
  icon: FileText,
  path: '/docs',
  description: 'Notes and summaries to read.',
  routes: [{ path: '/docs/*', page: lazy(() => import('./DocsRoutes')) }],
})
