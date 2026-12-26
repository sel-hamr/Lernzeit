/**
 * Per-address limits for the OAuth routes anyone can call, and the sign-in's limit per address and email
 * (`oauth_hits` in D1). A request is
 * written down and counted in one transaction, so requests sent in parallel cannot all slip
 * under the limit; a refused one is taken off again, so the table holds at most `max` rows per
 * address and route.
 */

export interface Limit {
  /** Which route the rows belong to. */
  bucket: string
  max: number
  windowMs: number
}

const HOUR = 60 * 60 * 1000

/** At most 10 client registrations per address an hour. */
export const REGISTER_LIMIT: Limit = { bucket: 'register', max: 10, windowMs: HOUR }
/** At most 30 openings or submissions of the authorize page, together, per address in 15 minutes. */
export const AUTHORIZE_LIMIT: Limit = { bucket: 'authorize', max: 30, windowMs: HOUR / 4 }

/**
 * At most 200 KV-writing sign-in steps a day from all addresses together: a client registration, an
 * opening of the authorize page, and a new page after a wrong password. Each costs a KV write or
 * two, and the free plan allows 1,000 a day for everything, tokens included; the per-address limits
 * alone would let one address spend them all (30 openings per 15 minutes is 2,880 a day), and with
 * them Claude's refreshes. Counted only for hits the per-address limit let through.
 */
export const SIGN_IN_BUDGET: Limit = { bucket: 'sign-in-day', max: 200, windowMs: 24 * HOUR }

/** What a refused hit says once the budget is spent. */
export const BUDGET_SPENT = 'Too many sign-in attempts today. Try again tomorrow.'

/** Counts one KV-writing sign-in step against SIGN_IN_BUDGET and says whether it is still allowed. */
export function withinSignInBudget(db: D1Database): Promise<boolean> {
  return withinLimit(db, SIGN_IN_BUDGET, 'all')
}

/**
 * At most 20 failed sign-ins an hour from one address for one email, half of what the limit per
 * address (auth.ts) allows. There is no limit per email over all addresses, on purpose: anyone who
 * knows a User's email could use it up and lock them out.
 */
export const EMAIL_LIMIT: Limit = { bucket: 'sign-in-email', max: 20, windowMs: HOUR }
/**
 * At most 60 an hour from one IPv6 /48 for one email: whoever has a /48 has 65,536 of the /64 networks
 * EMAIL_LIMIT counts. Same bucket, so what clears an email's tries clears these too.
 */
export const EMAIL_NETWORK_LIMIT: Limit = { ...EMAIL_LIMIT, max: 60 }

/** Takes failed tries off the limits per email: those of `who`, an email's hash with an address after a space, or of the hash from every address. */
export function forgetEmailTries(db: D1Database, who: string): D1PreparedStatement {
  return db.prepare("DELETE FROM oauth_hits WHERE bucket = ?1 AND (ip = ?2 OR substr(ip, 1, length(?2) + 1) = ?2 || ' ')").bind(EMAIL_LIMIT.bucket, who)
}

/**
 * The address a limit counts: an IPv4 address as it is, and of an IPv6 address its /64 network, since
 * one connection commonly has a whole /64 to pick addresses from.
 */
export function limitedAddress(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return mapped[1]
  if (!ip.includes(':')) return ip
  const [head, tail] = ip.split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const zeros = tail === undefined ? [] : Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0')
  const network = [...start, ...zeros, ...end].slice(0, 4).map((group) => group.toLowerCase().replace(/^0+(?=.)/, ''))
  return `${network.join(':')}::/64`
}

/** The /48 of an IPv6 /64 from limitedAddress; null for any other address. */
export function widerNetwork(address: string): string | null {
  return address.endsWith('::/64') ? `${address.split(':').slice(0, 3).join(':')}::/48` : null
}

/** Counts this request against `limit` and says whether it is still allowed. */
export async function withinLimit(db: D1Database, limit: Limit, who: string): Promise<boolean> {
  return (await countHit(db, limit, who)) !== null
}

/** Counts a hit of `who` (an address, say) against `limit`: the statement that takes it off again, or null when it is over the limit. */
export async function countHit(db: D1Database, limit: Limit, who: string): Promise<D1PreparedStatement | null> {
  const now = Date.now()
  const [, inserted, counted] = await db.batch<{ id: number } | { n: number }>([
    db.prepare('DELETE FROM oauth_hits WHERE bucket = ? AND at <= ?').bind(limit.bucket, now - limit.windowMs),
    db.prepare('INSERT INTO oauth_hits (bucket, ip, at) VALUES (?, ?, ?) RETURNING rowid AS id').bind(limit.bucket, who, now),
    db.prepare('SELECT COUNT(*) AS n FROM oauth_hits WHERE bucket = ? AND ip = ?').bind(limit.bucket, who),
  ])
  const forget = db.prepare('DELETE FROM oauth_hits WHERE rowid = ?').bind((inserted.results[0] as { id: number }).id)
  if ((counted.results[0] as { n: number }).n <= limit.max) return forget
  await forget.run()
  return null
}
