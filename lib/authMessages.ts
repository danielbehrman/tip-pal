// Task 34: clear sign-in messages. Supabase returns code "email_not_confirmed"
// when the address has not been verified yet.
export type SignInProblem = "unconfirmed" | "credentials"

export function classifySignInError(err: { code?: string; message?: string } | null | undefined): SignInProblem {
  if (!err) return "credentials"
  if (err.code === "email_not_confirmed" || /email not confirmed/i.test(err.message ?? "")) return "unconfirmed"
  return "credentials"
}

export function signInErrorText(problem: SignInProblem): string {
  return problem === "unconfirmed"
    ? "Confirm your email first. Open the link we sent you, then sign in."
    : "Incorrect email or password"
}
