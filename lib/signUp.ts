// Fix round bug 6: sign-up needs an "I am 18 or older" confirmation. It travels as
// sign-up metadata, which Supabase keeps on the auth user with its creation time.
// Task 64: AI consent is no longer asked at sign-up; the new-user trigger stores no
// answer (null) when the metadata has none, and the first parse asks.
export const ADULT_LABEL = "I am 18 or older"
export const ADULT_REQUIRED_TEXT = "Tip Pal is for adults. Tick \"I am 18 or older\" to create an account."

export function signUpMetadata(opts: { adultConfirmed: boolean }) {
  if (!opts.adultConfirmed) throw new Error("18 or older confirmation required")
  return { adult_confirmed: true }
}
