// Fix round bug 6: sign-up needs an "I am 18 or older" confirmation. It travels as
// sign-up metadata, which Supabase keeps on the auth user with its creation time.
// Task 64: AI consent is no longer asked at sign-up; the new-user trigger stores no
// answer (null) when the metadata has none, and the first parse asks.
import { PASSWORDS_DONT_MATCH_TEXT, passwordLengthError } from "./passwordRules"

export const ADULT_LABEL = "I am 18 or older"
export const ADULT_REQUIRED_TEXT = "Tip Pal is for adults. Tick \"I am 18 or older\" to create an account."

export function signUpMetadata(opts: { adultConfirmed: boolean }) {
  if (!opts.adultConfirmed) throw new Error("18 or older confirmation required")
  return { adult_confirmed: true }
}

/**
 * Task 70: the sign-up checks, in order, before Supabase is called: 18 or older,
 * then the minimum length (Task 58), then the two password fields match.
 * Returns the message to show, or null when sign-up may go ahead.
 */
export function signUpFormError(opts: { adultConfirmed: boolean; password: string; confirmPassword: string }): string | null {
  if (!opts.adultConfirmed) return ADULT_REQUIRED_TEXT
  const tooShort = passwordLengthError(opts.password)
  if (tooShort) return tooShort
  if (opts.password !== opts.confirmPassword) return PASSWORDS_DONT_MATCH_TEXT
  return null
}
