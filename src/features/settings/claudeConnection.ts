import { useEffect, useState } from 'react'
import { listConnectedApps } from '@/sync/api'

/** Whether an app such as Claude is connected to the User's cloud: `unknown` when the cloud could not say. */
export type ClaudeConnection = 'connected' | 'none' | 'unknown'

/** Whether Claude can save to the cloud, and so reach this app. Undefined while the cloud is asked. */
export function useClaudeConnection(): ClaudeConnection | undefined {
  const [state, setState] = useState<ClaudeConnection>()
  useEffect(() => {
    let current = true
    listConnectedApps().then(
      (list) => current && setState(list.length ? 'connected' : 'none'),
      () => current && setState('unknown'),
    )
    return () => {
      current = false
    }
  }, [])
  return state
}

/** A new chat on claude.ai with the prompt already typed in, ready to send. */
export const claudeUrl = (prompt: string) => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`
