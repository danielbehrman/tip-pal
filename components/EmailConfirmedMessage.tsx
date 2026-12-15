"use client"

// Task 60: the /email-confirmed heading and message. Reads only the page's own
// URL (no Supabase client) and never renders anything taken from it.
// Relative imports so the view can be rendered in tests.
import { useEffect, useRef, useState } from "react"
import { ConfirmLinkStatus, EMAIL_CONFIRMED_TEXT, EMAIL_LINK_EXPIRED_TEXT, confirmLinkStatus } from "../lib/emailVerified"
import { APP_OPEN_URL, isAppleMobileDevice } from "../lib/appUrl"
import { AppReturnButtonsView } from "./AppReturnButtons"

/** Task 67: try to open the app by itself only for a confirmed link on an iPhone or iPad. */
export function shouldAutoOpenApp(status: ConfirmLinkStatus, userAgent: string, maxTouchPoints: number): boolean {
  return status === "confirmed" && isAppleMobileDevice(userAgent, maxTouchPoints)
}

/**
 * Task 68: confirmed on iPhone or iPad, "Open Tip Pal" then a grey "Go to sign in";
 * confirmed elsewhere, and expired anywhere, only the blue "Go to sign in".
 */
export function EmailConfirmedView({ status, appleMobile = false }: { status: ConfirmLinkStatus; appleMobile?: boolean }) {
  if (status === "checking") return null
  const expired = status === "expired"
  return (
    <>
      <h1 className="text-2xl font-bold" style={{ color: "var(--color-text-primary)" }}>
        {expired ? "Link expired" : "Email confirmed"}
      </h1>
      <p className="text-base" role={expired ? "alert" : undefined} style={{ color: "var(--color-text-primary)" }}>
        {expired ? EMAIL_LINK_EXPIRED_TEXT : EMAIL_CONFIRMED_TEXT}
      </p>
      <AppReturnButtonsView appleMobile={!expired && appleMobile} />
    </>
  )
}

export default function EmailConfirmedMessage() {
  const [status, setStatus] = useState<ConfirmLinkStatus>("checking")
  const [appleMobile, setAppleMobile] = useState(false)
  const triedApp = useRef(false)
  useEffect(() => {
    const s = confirmLinkStatus(window.location.hash, window.location.search)
    setStatus(s)
    setAppleMobile(isAppleMobileDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0))
    // Task 67: once, confirmed only, iPhone and iPad only. The buttons stay as the fallback.
    if (!triedApp.current && shouldAutoOpenApp(s, navigator.userAgent, navigator.maxTouchPoints ?? 0)) {
      triedApp.current = true
      window.location.href = APP_OPEN_URL
    }
  }, [])
  return <EmailConfirmedView status={status} appleMobile={appleMobile} />
}
