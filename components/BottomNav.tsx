"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import type { ReactNode } from "react"

function TodayIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="4"/>
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M17.66 6.34l-1.41 1.41M4.93 19.07l1.41-1.41"/>
    </svg>
  )
}

function HistoryIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/>
      <path d="M12 7v5l3 3"/>
    </svg>
  )
}

function FoodsIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/>
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>
    </svg>
  )
}

function SettingsIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="3"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  )
}

const TABS: Array<{ label: string; href: string; icon: ReactNode }> = [
  { label: "Today", href: "/daily", icon: <TodayIcon /> },
  { label: "History", href: "/history", icon: <HistoryIcon /> },
  { label: "Rec. Foods", href: "/foods", icon: <FoodsIcon /> },
  { label: "Settings", href: "/settings", icon: <SettingsIcon /> },
]

const HIDDEN_ROUTES = new Set(["/login", "/setup", "/onboarding", "/", "/privacy", "/disclaimer", "/reset-password", "/email-confirmed"])

export default function BottomNav() {
  const pathname = usePathname()
  // Native builds set trailingSlash: true (next.config.ts), so usePathname()
  // returns e.g. "/login/" there vs "/login" on web — normalize before matching.
  const normalizedPathname = pathname !== "/" ? pathname.replace(/\/$/, "") : pathname

  if (HIDDEN_ROUTES.has(normalizedPathname)) return null

  return (
    <>
    {/* Task 35: the spacer that keeps content clear of the nav lives here, so
        screens without the nav (login, setup) get no extra height and no scroll. */}
    <div aria-hidden="true" style={{ height: 90 }} />
    <nav
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full flex items-center"
      style={{
        maxWidth: 430,
        background: "#fff",
        borderTop: "0.5px solid var(--color-primary-border)",
        paddingTop: 8,
        paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 10px)",
        zIndex: 50,
      }}
    >
      {TABS.map(tab => {
        const active = pathname.startsWith(tab.href)
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className="flex-1 flex flex-col items-center gap-1 py-2 no-underline"
            style={{
              color: active ? "var(--color-primary-mid)" : "var(--color-primary-border)",
              fontWeight: active ? 500 : 400,
              fontSize: 12,
            }}
          >
            {tab.icon}
            {tab.label}
          </Link>
        )
      })}
    </nav>
    </>
  )
}
