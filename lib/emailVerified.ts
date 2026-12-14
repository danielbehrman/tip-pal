// Email verification is required to use the app. Supabase's "Confirm email"
// setting is the real gate (no session until the link is opened); this check is
// the app's second layer for any session that exists without a confirmed email.
export function isEmailConfirmed(user: { email_confirmed_at?: string | null } | null | undefined): boolean {
  return !!user?.email_confirmed_at
}

// Task 57: the /email-confirmed page's message.
export const EMAIL_CONFIRMED_TEXT = "Your email is confirmed. Return to the Tip Pal app and sign in."

// Task 60: an expired or already-used confirmation link. Supabase still redirects
// to /email-confirmed, with the error in the hash (#error=access_denied&error_code=otp_expired)
// or the query string. The page only checks whether these keys are present; it
// never shows their values.
export const EMAIL_LINK_EXPIRED_TEXT =
  "This link has expired or was already used. If you already confirmed, sign in. If not, sign in and we will send a new link."

const LINK_ERROR_KEYS = ["error", "error_code", "error_description"]

export type ConfirmLinkStatus = "checking" | "confirmed" | "expired"

/** "expired" when the hash or the query string carries any Supabase error key, otherwise "confirmed". */
export function confirmLinkStatus(hash: string, search: string): ConfirmLinkStatus {
  const has = (part: string) => {
    const params = new URLSearchParams(part.replace(/^[#?]/, ""))
    return LINK_ERROR_KEYS.some(k => params.has(k))
  }
  return has(hash) || has(search) ? "expired" : "confirmed"
}
