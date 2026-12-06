import { getOAuthApi } from '@cloudflare/workers-oauth-provider'
import { SELF } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeEach, describe, expect, it } from 'vitest'
import { PASSWORD, EMAIL, clearSyncData, login, seedOwner, seedUser, sessionCookie, deviceToken } from './helpers.ts'
import { oauthOptions } from '../src/index.ts'
import { ORIGIN, connect, mcp } from './oauthHelpers.ts'

beforeEach(async () => {
  await seedOwner()
  await clearSyncData()
  // The OAuth store outlives a test; start each one with nothing connected.
  const oauth = getOAuthApi(oauthOptions(ORIGIN), env)
  for (const user of ['owner', 'sam']) {
    for (const grant of (await oauth.listUserGrants(user)).items) await oauth.revokeGrant(grant.id, user)
  }
})

const GRANTS = `${ORIGIN}/api/mcp/grants`

async function bearer(): Promise<Record<string, string>> {
  return { Authorization: `Bearer ${await deviceToken()}` }
}

interface Grant {
  id: string
  clientName: string
  createdAt: number
}

describe('the connected apps', () => {
  it('need the owner to be signed in', async () => {
    expect((await SELF.fetch(GRANTS)).status).toBe(401)
    expect((await SELF.fetch(`${GRANTS}/anything`, { method: 'DELETE' })).status).toBe(401)
  })

  it('lists a connected client by name and date, without any token', async () => {
    const { tokens } = await connect('Claude Desktop')
    const response = await SELF.fetch(GRANTS, { headers: await bearer() })
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const text = await response.text()
    expect(text).not.toContain(tokens.access_token)
    expect(text).not.toContain(tokens.refresh_token)
    const grants = JSON.parse(text) as Grant[]
    expect(grants).toHaveLength(1)
    expect(grants[0]).toEqual({ id: expect.any(String), clientName: 'Claude Desktop', createdAt: expect.any(Number) })
    expect(Math.abs(grants[0].createdAt - Date.now())).toBeLessThan(60_000)
  })

  it('answers with an empty list when nothing is connected, also to a browser session', async () => {
    const session = sessionCookie(await login({ email: EMAIL, password: PASSWORD }))
    const response = await SELF.fetch(GRANTS, { headers: { Cookie: session } })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual([])
  })

  it('Disconnect revokes the grant, so its token is refused', async () => {
    const { tokens } = await connect()
    const headers = await bearer()
    expect((await mcp('tools/list', tokens.access_token)).status).toBe(200)
    const [grant] = await (await SELF.fetch(GRANTS, { headers })).json<Grant[]>()

    const removed = await SELF.fetch(`${GRANTS}/${encodeURIComponent(grant.id)}`, { method: 'DELETE', headers })
    expect(removed.status).toBe(204)
    expect(removed.headers.get('Cache-Control')).toBe('no-store')

    expect((await mcp('tools/list', tokens.access_token)).status).toBe(401)
    expect(await (await SELF.fetch(GRANTS, { headers })).json()).toEqual([])
  })

  it('Disconnect of an unknown grant is a 404', async () => {
    const response = await SELF.fetch(`${GRANTS}/nothing`, { method: 'DELETE', headers: await bearer() })
    expect(response.status).toBe(404)
  })
})

describe("each User's connected apps", () => {
  async function samHeaders(): Promise<Record<string, string>> {
    const response = await login({ email: 'sam@example.com', password: PASSWORD, device: { name: 'Phone' } })
    return { Authorization: `Bearer ${(await response.json<{ token: string }>()).token}` }
  }

  beforeEach(async () => {
    await seedUser({ id: 'sam', email: 'sam@example.com', role: 'normal' })
  })

  it("show only the signed-in User's own apps", async () => {
    await connect('Claude Desktop')
    await connect('Claude Code', undefined, 'sam@example.com')
    const names = async (headers: Record<string, string>) => (await (await SELF.fetch(GRANTS, { headers })).json<Grant[]>()).map((grant) => grant.clientName)
    expect(await names(await samHeaders())).toEqual(['Claude Code'])
    expect(await names(await bearer())).toEqual(['Claude Desktop'])
  })

  it("Disconnect works on the User's own apps only", async () => {
    const owner = await connect('Claude Desktop')
    const sam = await connect('Claude Code', undefined, 'sam@example.com')
    const headers = await samHeaders()
    const [ownerGrant] = await (await SELF.fetch(GRANTS, { headers: await bearer() })).json<Grant[]>()
    expect((await SELF.fetch(`${GRANTS}/${encodeURIComponent(ownerGrant.id)}`, { method: 'DELETE', headers })).status).toBe(404)
    expect((await mcp('tools/list', owner.tokens.access_token)).status).toBe(200)

    const [samGrant] = await (await SELF.fetch(GRANTS, { headers })).json<Grant[]>()
    expect((await SELF.fetch(`${GRANTS}/${encodeURIComponent(samGrant.id)}`, { method: 'DELETE', headers })).status).toBe(204)
    expect((await mcp('tools/list', sam.tokens.access_token)).status).toBe(401)
  })
})

describe('the connector address', () => {
  it('needs the owner to be signed in', async () => {
    expect((await SELF.fetch(`${ORIGIN}/api/mcp/info`)).status).toBe(401)
  })

  it('is the address the Worker was reached at, plus /mcp, never cached', async () => {
    const response = await SELF.fetch('https://lernzeit.example.workers.dev/api/mcp/info', { headers: await bearer() })
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ url: 'https://lernzeit.example.workers.dev/mcp' })
  })
})
