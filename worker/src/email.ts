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
