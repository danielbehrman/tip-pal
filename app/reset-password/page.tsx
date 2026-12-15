"use client"

// Task 56: the page the password reset email links to (web; on iPhone it opens in
// Safari). The Supabase client reads the recovery link from the URL and fires
// PASSWORD_RECOVERY; getSession is the fallback when the event fired first.
import { useEffect, useState } from "react"
import Link from "next/link"
import OpenAppButton from "@/components/OpenAppButton"
import { getClient } from "@/lib/supabase"
import {
  PASSWORD_HINT,
  PASSWORD_UPDATED_TEXT,
  RESET_LINK_EXPIRED_TEXT,
  RecoveryStatus,
  newPasswordError,
  recoveryStatusAfterCheck,
  updatePasswordErrorText,
} from "@/lib/passwordRules"

const inputStyle = { border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)" }

export default function ResetPasswordPage() {
  const [status, setStatus] = useState<RecoveryStatus>("checking")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const client = getClient()
    const { data: { subscription } } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" && session) setStatus(s => (s === "checking" || s === "expired" ? "ready" : s))
    })
    client.auth.getSession().then(({ data }) => {
      setStatus(s => recoveryStatusAfterCheck(s, !!data.session))
    })
    return () => subscription.unsubscribe()
  }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const problem = newPasswordError(password, confirm)
    if (problem) { setError(problem); return }
    setError(null)
    setStatus("saving")
    const client = getClient()
    const { error: updateError } = await client.auth.updateUser({ password })
    if (updateError) {
      setError(updatePasswordErrorText(updateError))
      setStatus("ready")
      return
    }
    // The recovery link signed this browser in; sign it out here only, so
    // "Go to sign in" shows the sign-in form. Other devices stay signed in.
    await client.auth.signOut({ scope: "local" }).catch(() => {})
    setStatus("done")
  }

  return (
    <main className="flex flex-col min-h-[100dvh] px-6 gap-4" style={{ background: "var(--color-bg)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 3rem)", paddingBottom: "2.5rem" }}>
      <h1 className="text-2xl font-bold" style={{ color: "var(--color-text-primary)" }}>Set a new password</h1>

      {status === "checking" && (
        <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>Checking your link…</p>
      )}

      {status === "expired" && (
        <div className="flex flex-col gap-4">
          <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>{RESET_LINK_EXPIRED_TEXT}</p>
          <Link
            href="/login?forgot=1"
            className="w-full py-4 rounded-xl text-base font-semibold text-white text-center"
            style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
          >
            Request a new link
          </Link>
        </div>
      )}

      {(status === "ready" || status === "saving") && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <input
            type="password"
            placeholder="New password"
            aria-label="New password"
            autoComplete="new-password"
            value={password}
            onChange={e => setPassword(e.target.value)}
            aria-describedby="new-password-hint"
            className="w-full px-4 py-3 text-base rounded-xl outline-none"
            style={{ ...inputStyle, minHeight: 44 }}
          />
          <p id="new-password-hint" className="text-sm -mt-2" style={{ color: "var(--color-text-secondary)" }}>{PASSWORD_HINT}</p>
          <input
            type="password"
            placeholder="Confirm new password"
            aria-label="Confirm new password"
            autoComplete="new-password"
            value={confirm}
            onChange={e => setConfirm(e.target.value)}
            className="w-full px-4 py-3 text-base rounded-xl outline-none"
            style={{ ...inputStyle, minHeight: 44 }}
          />
          {error && (
            <p className="text-sm" role="alert" style={{ color: "#dc2626" }}>{error}</p>
          )}
          <button
            type="submit"
            disabled={status === "saving"}
            className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
            style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
          >
            {status === "saving" ? "Saving…" : "Save new password"}
          </button>
        </form>
      )}

      {status === "done" && (
        <div className="flex flex-col gap-4">
          <p className="text-base" role="status" style={{ color: "var(--color-text-primary)" }}>{PASSWORD_UPDATED_TEXT}</p>
          {/* Task 67: button only, never opened automatically here. */}
          <OpenAppButton />
          <Link
            href="/login"
            className="w-full py-4 rounded-xl text-base font-semibold text-white text-center"
            style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
          >
            Go to sign in
          </Link>
        </div>
      )}
    </main>
  )
}
