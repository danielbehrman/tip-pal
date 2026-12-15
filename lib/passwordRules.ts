// Password rules shared by the sign-up form and /reset-password (Tasks 56, 58).
// Supabase's minimum is 8 (Project Owner, 2026-12-14); the app checks first so
// the user sees the rule in words. Sign-in never checks length: existing
// accounts with shorter passwords must still sign in.

export const MIN_PASSWORD_LENGTH = 8

export const PASSWORD_HINT = `At least ${MIN_PASSWORD_LENGTH} characters`
export const PASSWORD_TOO_SHORT_TEXT = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
// Task 70: one message for both password pairs (reset page and sign-up).
export const PASSWORDS_DONT_MATCH_TEXT = "Passwords do not match."

export const PASSWORD_UPDATED_TEXT = "Password updated. Return to the Tip Pal app and sign in."
export const RESET_LINK_EXPIRED_TEXT = "This link has expired or was already used. Request a new one."
export const PASSWORD_WEAK_TEXT = "That password is too easy to guess. Try a longer one, or mix in numbers and symbols."
export const PASSWORD_SAME_TEXT = "That's your current password. Choose a different one."
export const PASSWORD_UPDATE_FAILED_TEXT = "Couldn't update your password. Check your connection and try again."

/** Length only. Returns the message to show, or null when the password is long enough. */
export function passwordLengthError(password: string): string | null {
  return password.length < MIN_PASSWORD_LENGTH ? PASSWORD_TOO_SHORT_TEXT : null
}

/** The new-password form: long enough first, then both fields match. */
export function newPasswordError(password: string, confirm: string): string | null {
  return passwordLengthError(password) ?? (password === confirm ? null : PASSWORDS_DONT_MATCH_TEXT)
}

/** Words for an auth.updateUser({ password }) error. */
export function updatePasswordErrorText(err: { code?: string; message?: string; name?: string } | null | undefined): string {
  const code = err?.code ?? ""
  const message = err?.message ?? ""
  if (code === "same_password") return PASSWORD_SAME_TEXT
  if (code === "weak_password") {
    return /at least \d+ characters/i.test(message) ? PASSWORD_TOO_SHORT_TEXT : PASSWORD_WEAK_TEXT
  }
  if (/at least \d+ characters/i.test(message)) return PASSWORD_TOO_SHORT_TEXT
  if (code === "session_not_found" || code === "session_expired" || err?.name === "AuthSessionMissingError") {
    return RESET_LINK_EXPIRED_TEXT
  }
  return PASSWORD_UPDATE_FAILED_TEXT
}

export type RecoveryStatus = "checking" | "ready" | "expired" | "saving" | "done"

/**
 * Status once the client has read the link. A PASSWORD_RECOVERY event always wins;
 * otherwise a session (the getSession fallback) means ready, none means expired.
 * A status the user has moved past (saving, done) is never changed.
 */
export function recoveryStatusAfterCheck(current: RecoveryStatus, hasSession: boolean): RecoveryStatus {
  if (current !== "checking") return current
  return hasSession ? "ready" : "expired"
}
