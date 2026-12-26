import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider'
import type { Role } from '@lernzeit/core/roles'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  /** The OAuth provider's store: registered clients, grants and tokens (only their hashes). */
  OAUTH_KV: KVNamespace
  /** The hosts OAuth clients may redirect to, comma-separated (see redirects.ts); a default when unset. */
  OAUTH_REDIRECT_HOSTS?: string
  /** The owner's OpenRouter key, a secret (`wrangler secret put OPENROUTER_API_KEY`). Without it no OpenRouter voice is offered. */
  OPENROUTER_API_KEY?: string
  /** The OpenRouter speech model, such as google/gemini-3.8-flash-lite-tts. */
  OPENROUTER_MODEL?: string
  /** The model's voice for each Learning language. A language with none is not offered. */
  OPENROUTER_VOICE_DE?: string
  OPENROUTER_VOICE_FR?: string
  OPENROUTER_VOICE_EN?: string
  /** Not a binding: the OAuth provider puts its helpers here before it calls the Hono app or /mcp. */
  OAUTH_PROVIDER: OAuthHelpers
}

/**
 * The Worker's Hono environment: its bindings, and what `requireUser` found: the User whose
 * records the request works on (`userId`) and their role.
 */
export type AppEnv = { Bindings: Env; Variables: { userId: string; role: Role } }
