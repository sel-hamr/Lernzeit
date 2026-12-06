import { createMcpHandler } from '@modelcontextprotocol/server'
import type { User } from '../auth.ts'
import type { Env } from '../env.ts'
import { buildServer } from './server.ts'

/**
 * Answers one MCP request over streamable HTTP for `user`: the tools read the Library and their
 * Progress, and change the Library only for an Admin. The caller has already signed the User in
 * and read their role. Stateless: each request gets a fresh server (and so a fresh D1 store per
 * tool call), and both current and 2025-era clients are served.
 */
export function mcpFetch(request: Request, env: Env, user: Pick<User, 'id' | 'role'>): Promise<Response> {
  const handler = createMcpHandler(() => buildServer(env, user), { legacy: 'stateless', onerror: (error) => console.error('Lernzeit MCP error', error) })
  return handler.fetch(request)
}
