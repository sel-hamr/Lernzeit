/**
 * Email addresses as Users sign in with them. Kept free of Worker types, since `npm run cloud:owner`
 * (Node) checks addresses with it too.
 */

/** The email as it is stored and compared: trimmed and lower-case. Null when it is not an address. */
export function normalEmail(input: string): string | null {
  const email = input.trim().toLowerCase()
  const control = [...email].some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
  return control || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? null : email
}

/** The email's SHA-256 in hex: what the sign-in limit per email keeps, so its table is no list of emails (rateLimit.ts). */
export async function emailHash(email: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
