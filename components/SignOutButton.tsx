"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { signOut } from "@/lib/supabase"

// Task 33: header sign-out for signed-in screens that hide the bottom nav
// (setup, onboarding), so sign-out is reachable from every screen.
export default function SignOutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function handleSignOut() {
    setBusy(true)
    try {
      await signOut()
    } catch {
      // Sign out locally even if the network call fails.
    } finally {
      router.replace("/login")
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={busy}
      className="text-sm font-medium text-white disabled:opacity-50"
      style={{ minHeight: 44, minWidth: 44, textDecoration: "underline" }}
    >
      Sign out
    </button>
  )
}
