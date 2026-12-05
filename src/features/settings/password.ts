/** The fewest characters a new password may have. The cloud checks it too (worker/src/password.ts). */
export const MIN_PASSWORD_LENGTH = 10

/** What is wrong with a new password, in words, or undefined when it can be sent. */
export function newPasswordProblem(password: string, again = password): string | undefined {
  if (password.length < MIN_PASSWORD_LENGTH) return `The password needs at least ${MIN_PASSWORD_LENGTH} characters.`
  if (password !== again) return 'The two new passwords do not match.'
  return undefined
}
