"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import ScheduleReview from "@/components/ScheduleReview"
import SignOutButton from "@/components/SignOutButton"
import { ParsedSchedule } from "@/lib/types"
import PlanParser from "@/components/PlanParser"
import { saveSchedule, saveDoseState, getSession, fetchFamilyName } from "@/lib/supabase"
import { todayDateString } from "@/lib/schedule"
import { emptySchedule } from "@/lib/manualFoods"

type View = "paste" | "review" | "error"

export default function SetupPage() {
  const router = useRouter()
  const [view, setView] = useState<View>("paste")
  const [knownNames, setKnownNames] = useState<string[]>([])
  const [parsedSchedule, setParsedSchedule] = useState<ParsedSchedule | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    getSession().then((session) => {
      if (!session) { router.replace("/login"); return }
      fetchFamilyName().then(n => setKnownNames(n ? [n] : []), () => {})
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // D9: a new account can skip parsing. Save an empty schedule and add foods by hand.
  async function handleManual() {
    try {
      await saveSchedule(emptySchedule())
      await saveDoseState({
        currentWeek: 1,
        currentDay: 1,
        checkedFoods: {},
        cycleStartDate: todayDateString(),
        skipCount: 0,
      })
      router.push("/edit-foods?setup=1")
    } catch {
      setError("Couldn't start your schedule. Check your connection and try again.")
      setView("error")
    }
  }

  async function handleConfirm() {
    if (!parsedSchedule) return
    try {
      await saveSchedule(parsedSchedule)
      await saveDoseState({
        currentWeek: 1,
        currentDay: 1,
        checkedFoods: {},
        cycleStartDate: todayDateString(),
        skipCount: 0,
      })
      router.push("/onboarding")
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
          ? String((err as { message: unknown }).message)
          : "Failed to save schedule. Please try again."
      setError(msg)
      setView("error")
    }
  }

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--color-bg)" }}>
      {/* Orange header with empty ring avatar */}
      <header
        className="flex items-center gap-4 px-4 pb-4"
        style={{ background: "var(--color-primary)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.25rem)" }}
      >
        {/* Empty progress ring avatar */}
        <div className="relative flex items-center justify-center shrink-0" style={{ width: 60, height: 60 }}>
          <svg width="60" height="60" viewBox="0 0 60 60">
            <circle cx="30" cy="30" r="26" fill="none" stroke="var(--color-primary-border)" strokeWidth="4" />
          </svg>
          <div
            className="absolute rounded-full overflow-hidden flex items-center justify-center"
            style={{ width: 44, height: 44, background: "var(--color-primary-light)", fontSize: 22 }}
          >
            🧒
          </div>
        </div>
        <h1 className="text-xl font-semibold text-white flex-1">Load your dosing plan</h1>
        <SignOutButton />
      </header>

      {/* Paste, preview and send (D6, D7, D8, D11) */}
      {view === "paste" && (
        <PlanParser
          heading="Paste your dosing plan"
          knownNames={knownNames}
          onParsed={schedule => { setParsedSchedule(schedule); setView("review") }}
          onManual={handleManual}
        />
      )}

      {/* Review view */}
      {view === "review" && parsedSchedule && (
        <div className="px-4 pt-6 pb-24">
          <ScheduleReview
            schedule={parsedSchedule}
            onScheduleChange={setParsedSchedule}
            onConfirm={handleConfirm}
            onBack={() => setView("paste")}
          />
        </div>
      )}

      {/* Error view */}
      {view === "error" && (
        <div className="px-4 pt-6 pb-24 flex flex-col gap-4">
          <p className="text-sm font-medium" style={{ color: "#dc2626" }}>
            Error: {error}
          </p>
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={() => { setView("paste"); setError("") }}
          >
            Try Again
          </button>
        </div>
      )}
    </div>
  )
}
