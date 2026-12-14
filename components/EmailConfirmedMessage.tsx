"use client"

// Task 60: the /email-confirmed heading and message. Reads only the page's own
// URL (no Supabase client) and never renders anything taken from it.
// Relative imports so the view can be rendered in tests.
import { useEffect, useState } from "react"
import { ConfirmLinkStatus, EMAIL_CONFIRMED_TEXT, EMAIL_LINK_EXPIRED_TEXT, confirmLinkStatus } from "../lib/emailVerified"

export function EmailConfirmedView({ status }: { status: ConfirmLinkStatus }) {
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
    </>
  )
}

export default function EmailConfirmedMessage() {
  const [status, setStatus] = useState<ConfirmLinkStatus>("checking")
  useEffect(() => {
    setStatus(confirmLinkStatus(window.location.hash, window.location.search))
  }, [])
  return <EmailConfirmedView status={status} />
}
