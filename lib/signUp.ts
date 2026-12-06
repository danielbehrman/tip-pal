import { AI_CONSENT_VERSION } from "./consent"

// Fix round bug 6: sign-up needs an "I am 18 or older" confirmation. It travels as
// sign-up metadata, which Supabase keeps on the auth user with its creation time.
export const ADULT_LABEL = "I am 18 or older"
export const ADULT_REQUIRED_TEXT = "Tip Pal is for adults. Tick \"I am 18 or older\" to create an account."

export function signUpMetadata(opts: { aiConsent: boolean; adultConfirmed: boolean }) {
  if (!opts.adultConfirmed) throw new Error("18 or older confirmation required")
  return {
    ai_consent: opts.aiConsent ? "granted" : "declined",
    ai_consent_version: AI_CONSENT_VERSION,
    adult_confirmed: true,
  }
}
