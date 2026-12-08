// Email verification is required to use the app. Supabase's "Confirm email"
// setting is the real gate (no session until the link is opened); this check is
// the app's second layer for any session that exists without a confirmed email.
export function isEmailConfirmed(user: { email_confirmed_at?: string | null } | null | undefined): boolean {
  return !!user?.email_confirmed_at
}
