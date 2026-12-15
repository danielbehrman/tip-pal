"use client"

// Task 68: the way back after confirming an email or resetting a password.
// iPhone and iPad: "Open Tip Pal" is the primary button and "Go to sign in" a grey
// secondary one. Every other device: no "Open Tip Pal"; "Go to sign in" stays the
// primary blue button. No Supabase. Relative imports so it can be rendered in tests.
import { useEffect, useState } from "react"
import Link from "next/link"
import OpenAppButton from "./OpenAppButton"
import { isAppleMobileDevice } from "../lib/appUrl"

export const GO_TO_SIGN_IN = "Go to sign in"

/** The existing client-side iPhone and iPad check. False until the page has loaded in a browser. */
export function useIsAppleMobile(): boolean {
  const [apple, setApple] = useState(false)
  useEffect(() => {
    setApple(isAppleMobileDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0))
  }, [])
  return apple
}

export function AppReturnButtonsView({ appleMobile }: { appleMobile: boolean }) {
  return (
    <>
      {appleMobile && <OpenAppButton />}
      <Link
        href="/login"
        className={`w-full py-4 rounded-xl text-base font-semibold text-center ${appleMobile ? "" : "text-white"}`.trim()}
        style={
          appleMobile
            ? { background: "var(--color-primary-border)", color: "var(--color-text-primary)", minHeight: 44 }
            : { background: "var(--color-primary-mid)", minHeight: 44 }
        }
      >
        {GO_TO_SIGN_IN}
      </Link>
    </>
  )
}

export default function AppReturnButtons() {
  return <AppReturnButtonsView appleMobile={useIsAppleMobile()} />
}
