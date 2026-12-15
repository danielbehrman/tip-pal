"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import Link from "next/link"
import { getSession, getClient } from "@/lib/supabase"
import { isEmailConfirmed } from "@/lib/emailVerified"
import { classifySignInError, signInErrorText } from "@/lib/authMessages"
import { signUpMetadata, signUpFormError, ADULT_LABEL, ADULT_REQUIRED_TEXT } from "@/lib/signUp"
import { RESEND_IDLE, ResendStatus, afterResend, cooldownSecondsLeft, resendButtonView, SPAM_FOLDER_TEXT } from "@/lib/resendCooldown"
import { authRedirectUrl, RESET_PASSWORD_PATH, EMAIL_CONFIRMED_PATH } from "@/lib/appUrl"
import { PASSWORD_HINT } from "@/lib/passwordRules"

type Mode = "signin" | "signup" | "forgot" | "check-email"

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>("signin")
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("") // Task 70: sign-up only
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [forgotSent, setForgotSent] = useState(false)
  const [adultConfirmed, setAdultConfirmed] = useState(false) // fix round bug 6: required, unticked by default
  const [unconfirmed, setUnconfirmed] = useState(false)
  const [resend, setResend] = useState<ResendStatus>(RESEND_IDLE)
  const [now, setNow] = useState(() => Date.now())

  // Tick once a second only while a resend cooldown is running.
  useEffect(() => {
    if (cooldownSecondsLeft(resend.sentAt, Date.now()) === 0) return
    const id = setInterval(() => {
      const t = Date.now()
      setNow(t)
      if (cooldownSecondsLeft(resend.sentAt, t) === 0) clearInterval(id)
    }, 1000)
    return () => clearInterval(id)
  }, [resend.sentAt])

  useEffect(() => {
    // Task 56: "Request a new link" on an expired reset page opens the Forgot password form.
    if (new URLSearchParams(window.location.search).get("forgot") === "1") setMode("forgot")
    getSession().then((session) => {
      if (session) router.replace("/daily")
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function switchMode(next: Mode) {
    setMode(next)
    setError(null)
    setForgotSent(false)
    setUnconfirmed(false)
    setResend(RESEND_IDLE)
  }

  async function handleResend() {
    setResend(prev => ({ ...prev, state: "sending" }))
    const { error } = await getClient().auth.resend({ type: "signup", email, options: { emailRedirectTo: authRedirectUrl(EMAIL_CONFIRMED_PATH) } })
    const t = Date.now()
    setNow(t)
    setResend(prev => afterResend(prev, !!error, t))
  }

  function renderResend(sentLabel: string) {
    const view = resendButtonView(resend, now, sentLabel)
    return (
      <div className="flex flex-col gap-1">
        <button
          type="button"
          onClick={handleResend}
          disabled={view.disabled}
          className="text-sm text-left font-medium disabled:opacity-60"
          style={{ color: "var(--color-primary-mid)", minHeight: 44 }}
        >
          {view.label}
        </button>
        {view.countdown && (
          <p className="text-xs" aria-live="polite" style={{ color: "var(--color-text-secondary)" }}>{view.countdown}</p>
        )}
      </div>
    )
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setUnconfirmed(false)
    const { data: signIn, error } = await getClient().auth.signInWithPassword({ email, password })
    // Email verification required: a sign-in with an unconfirmed email is signed out again.
    if (!error && !isEmailConfirmed(signIn.user)) {
      await getClient().auth.signOut().catch(() => {})
      setUnconfirmed(true)
      setError(signInErrorText("unconfirmed"))
      setLoading(false)
      return
    }
    if (error) {
      const problem = classifySignInError(error)
      setUnconfirmed(problem === "unconfirmed")
      setError(signInErrorText(problem))
      setLoading(false)
      return
    }
    setLoading(false)
    router.replace("/daily")
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault()
    // Task 70: 18 or older, then the length rule (Task 58), then the two fields match;
    // any failure stops here, so Supabase is not called.
    const problem = signUpFormError({ adultConfirmed, password, confirmPassword })
    if (problem) { setError(problem); return }
    setLoading(true)
    setError(null)
    // Bug 6: the 18 or older confirmation travels as metadata. Task 64: AI consent is
    // asked at the first parse, not here.
    const { data, error } = await getClient().auth.signUp({
      email,
      password,
      options: { data: signUpMetadata({ adultConfirmed }), emailRedirectTo: authRedirectUrl(EMAIL_CONFIRMED_PATH) },
    })
    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }
    setLoading(false)
    // Task 34: with email confirmation on there is no session yet, so say so instead of opening setup.
    if (!data.session || !isEmailConfirmed(data.user)) {
      if (data.session) await getClient().auth.signOut().catch(() => {})
      setMode("check-email")
      return
    }
    router.replace("/setup")
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await getClient().auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl(RESET_PASSWORD_PATH) })
    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }
    setForgotSent(true)
    setLoading(false)
  }

  return (
    <div className="flex flex-col min-h-[100dvh]" style={{ background: "var(--color-bg)" }}>
      {/* Orange hero */}
      <div
        className="flex flex-col items-center px-6 pb-12 gap-3"
        style={{ background: "var(--color-primary)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 5rem)" }}
      >
        <Image
          src="/apple-touch-icon.png"
          alt="Tip Pal"
          width={80}
          height={80}
          className="rounded-2xl"
        />
        <h1 className="text-2xl font-bold text-white">Tip Pal</h1>
        <p
          className="text-sm text-center"
          style={{ color: "rgba(255,255,255,0.85)" }}
        >
          Your family&apos;s daily dosing companion
        </p>
      </div>

      {/* Form area */}
      <div className="flex flex-col flex-1 px-6 pt-8 pb-10 gap-4">
        {/* Sign in */}
        {mode === "signin" && (
          <form onSubmit={handleSignIn} className="flex flex-col gap-4">
            <input
              type="email"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 text-base rounded-xl outline-none"
              style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)" }}
            />
            <input
              type="password"
              placeholder="Password"
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              className="w-full px-4 py-3 text-base rounded-xl outline-none"
              style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)" }}
            />
            {error && (
              <p className="text-sm" role="alert" style={{ color: "#dc2626" }}>{error}</p>
            )}
            {unconfirmed && (
              <>
                <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{SPAM_FOLDER_TEXT}</p>
                {renderResend("Link sent. Check your email.")}
              </>
            )}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
              style={{ background: "var(--color-primary-mid)" }}
            >
              {loading ? "Signing in…" : "Sign in"}
            </button>
            <button
              type="button"
              className="text-sm text-center"
              style={{ color: "var(--color-text-secondary)" }}
              onClick={() => switchMode("forgot")}
            >
              Forgot password?
            </button>
            <button
              type="button"
              className="text-sm text-center font-medium"
              style={{ color: "var(--color-primary-mid)" }}
              onClick={() => switchMode("signup")}
            >
              Create account
            </button>
          </form>
        )}

        {/* Sign up */}
        {mode === "signup" && (
          <form onSubmit={handleSignUp} className="flex flex-col gap-4">
            <p className="text-base font-semibold" style={{ color: "var(--color-text-primary)" }}>
              Create your account
            </p>
            <input
              type="email"
              placeholder="Email"
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
              className="w-full px-4 py-3 text-base rounded-xl outline-none"
              style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)" }}
            />
            <input
              type="password"
              placeholder="Password"
              aria-label="Password"
              autoComplete="new-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
              aria-describedby="signup-password-hint"
              className="w-full px-4 py-3 text-base rounded-xl outline-none"
              style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)", minHeight: 44 }}
            />
            <p id="signup-password-hint" className="text-sm -mt-2" style={{ color: "var(--color-text-secondary)" }}>{PASSWORD_HINT}</p>
            {/* Task 70: confirm password, sign-up only. */}
            <input
              type="password"
              placeholder="Confirm password"
              aria-label="Confirm password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              required
              className="w-full px-4 py-3 text-base rounded-xl outline-none"
              style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)", minHeight: 44 }}
            />
            <label className="flex items-center gap-3 text-sm font-semibold" style={{ color: "var(--color-text-primary)", minHeight: 44 }}>
              <input
                type="checkbox"
                checked={adultConfirmed}
                onChange={e => setAdultConfirmed(e.target.checked)}
                required
                className="shrink-0"
                style={{ width: 22, height: 22 }}
              />
              <span>{ADULT_LABEL}</span>
            </label>
            {error && (
              <p className="text-sm" style={{ color: "#dc2626" }}>{error}</p>
            )}
            {!adultConfirmed && (
              <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{ADULT_REQUIRED_TEXT}</p>
            )}
            <button
              type="submit"
              disabled={loading || !adultConfirmed}
              className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
              style={{ background: "var(--color-primary-mid)" }}
            >
              {loading ? "Creating account…" : "Create account"}
            </button>
            <button
              type="button"
              className="text-sm text-center"
              style={{ color: "var(--color-text-secondary)" }}
              onClick={() => switchMode("signin")}
            >
              Already have an account? Sign in
            </button>
          </form>
        )}

        {/* Task 34: sign-up done, email confirmation pending */}
        {mode === "check-email" && (
          <div className="flex flex-col gap-4">
            <p className="text-base font-semibold" style={{ color: "var(--color-text-primary)" }}>
              Check your email
            </p>
            <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
              We sent a link to {email}. Open it to confirm your address, then sign in here.
            </p>
            <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{SPAM_FOLDER_TEXT}</p>
            {renderResend("Link sent again.")}
            <button
              type="button"
              className="w-full py-4 rounded-xl text-base font-semibold text-white"
              style={{ background: "var(--color-primary-mid)" }}
              onClick={() => switchMode("signin")}
            >
              Back to sign in
            </button>
          </div>
        )}

        {/* Forgot password */}
        {mode === "forgot" && (
          <form onSubmit={handleForgotPassword} className="flex flex-col gap-4">
            <p className="text-base font-semibold" style={{ color: "var(--color-text-primary)" }}>
              Reset your password
            </p>
            {forgotSent ? (
              <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
                Check your email for a password reset link.
              </p>
            ) : (
              <>
                <input
                  type="email"
                  placeholder="Email"
                  autoComplete="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  className="w-full px-4 py-3 text-base rounded-xl outline-none"
                  style={{ border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)" }}
                />
                {error && (
                  <p className="text-sm" style={{ color: "#dc2626" }}>{error}</p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
                  style={{ background: "var(--color-primary-mid)" }}
                >
                  {loading ? "Sending…" : "Send reset email"}
                </button>
              </>
            )}
            <button
              type="button"
              className="text-sm text-center"
              style={{ color: "var(--color-text-secondary)" }}
              onClick={() => switchMode("signin")}
            >
              Back to sign in
            </button>
          </form>
        )}

        {/* Medical disclaimer */}
        <p
          className="text-xs text-center mt-auto pt-6"
          style={{ color: "var(--color-text-muted)" }}
        >
          Tip Pal is not a medical device and is not affiliated with the Food Allergy Institute or the Tolerance Induction Program. Always follow your provider&apos;s instructions.
        </p>
        <Link
          href="/privacy"
          className="text-xs text-center underline"
          style={{ color: "var(--color-text-secondary)" }}
        >
          Privacy policy
        </Link>
      </div>
    </div>
  )
}
