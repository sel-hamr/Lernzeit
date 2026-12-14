import { useEffect, useState } from 'react'
import { listConnectedApps } from '@/sync/api'

/**
 * Whether Claude can save to this library: `connected` when an app is connected to the cloud,
 * `none` when none is, `unknown` when the cloud could not say, and undefined while it is asked.
 */
export type ClaudeConnection = 'connected' | 'none' | 'unknown'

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
