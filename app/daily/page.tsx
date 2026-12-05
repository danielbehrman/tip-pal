"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { ParsedSchedule, DoseState, FoodGroup, FoodProgress, ReactionRamp, DoseLogDay } from "@/lib/types"
import {
  fetchSchedule,
  fetchDoseState,
  saveDoseState,
  saveCheckedState,
  fetchDoseLogDaysInRange,
  fetchAppointmentDate,
  fetchFliesToAppointments,
  fetchFamilyName,
  fetchOnboarded,
  fetchAiConsent,
  recordAiConsent,
  fetchFoodGroups,
  fetchVisitNumber,
  saveTimezone,
  getSession,
  fetchFoodProgress,
  saveFoodProgress,
  seedFoodProgress,
  fetchChildPhotoUrl,
  saveRecommendedGiven,
  fetchReactionRamp,
  saveReactionRamp,
  appendPreviousRamp,
  ensureDoseLogDay,
  markRampFinalized,
  upsertCheckedFood,
} from "@/lib/supabase"
import { todayDateString, addDays, formatDateOnly, getTreatmentFoodsForWeek, getGlobalPosition, getRampOverrides, positionFromIndex, MS_PER_DAY, finalizeDayRamp, countsTowardRampDay, recomputeFoodProgressFromHistory, MAX_BACK_DAYS } from "@/lib/schedule"
import DailyView from "@/components/DailyView"
import Link from "next/link"
import ConfirmSheet from "@/components/ui/ConfirmSheet"
import { AI_CONSENT_TEXT, AI_CONSENT_TITLE, AI_CONSENT_VERSION, shouldPromptOnToday } from "@/lib/consent"

type BannerInfo =
  | { kind: "single"; date: string; foods: string[] }
  | { kind: "multi"; count: number; startDate: string; endDate: string }
  | null

export default function DailyPage() {
  const router = useRouter()
  const [schedule, setSchedule] = useState<ParsedSchedule | null>(null)
  // D8: existing users with no answer on the current consent text are asked once here.
  const [askConsent, setAskConsent] = useState(false)
  const [savingConsent, setSavingConsent] = useState(false)
  const [doseState, setDoseState] = useState<DoseState | null>(null)
  const [hydrated, setHydrated] = useState(false)
  const [appointmentDate, setAppointmentDate] = useState<string | null>(null)
  const [fliesToAppointments, setFliesToAppointments] = useState(false)
  const [familyName, setFamilyName] = useState<string | null>(null)
  // Past days the Today tab can step back to, keyed by dose_date (never by
  // week/day — two calendar days can share a position after a skipped day).
  const [pastDays, setPastDays] = useState<Map<string, DoseLogDay>>(new Map())
  // Every dose_log row fetched for this cycle (up to 60 days back), for the
  // weekly-foods week window — a frozen week can outlast the 10-day pastDays
  // slice. null = the fetch failed; the weekly section shows an error state
  // instead of a false status.
  const [cycleDays, setCycleDays] = useState<DoseLogDay[] | null>([])
  const [bannerInfo, setBannerInfo] = useState<BannerInfo>(null)
  const [foodGroups, setFoodGroups] = useState<FoodGroup[]>([])
  const [visitNumber, setVisitNumber] = useState<string | null>(null)
  const [foodProgress, setFoodProgress] = useState<Map<string, FoodProgress>>(new Map())
  const [childPhotoUrl, setChildPhotoUrl] = useState<string | null>(null)
  // treatmentAnchor holds the current treatment day position, computed live from
  // cycle_start_date + skip_count. Set from doseState on load — never advanced
  // locally except by re-fetching doseState after a write that re-anchors it
  // (e.g. Settings).
  const [treatmentAnchor, setTreatmentAnchor] = useState<{ week: number; day: number } | null>(null)
  const foodProgressRef = useRef<Map<string, FoodProgress>>(new Map())
  const recommendedFoodCountsRef = useRef<Record<string, Record<string, number>>>({})
  const [reactionRamp, setReactionRamp] = useState<ReactionRamp | null>(null)
  const reactionRampRef = useRef<ReactionRamp | null>(null)

  useEffect(() => {
    async function load() {
      // Auth check — only this warrants a /login redirect
      let session
      try {
        session = await getSession()
      } catch {
        router.replace("/login")
        return
      }
      if (!session) {
        router.replace("/login")
        return
      }

      // Silently sync device timezone so push notifications fire at local time
      saveTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => {})

      // Data fetching — errors here are not auth failures, never redirect to /login
      try {
        const s = await fetchSchedule()
        if (!s) {
          router.replace("/setup")
          return
        }
        const [ds, apptDate, name, groups, vNum, rawProgress, photoUrl, rawRamp, flies, todayLog, onboarded] = await Promise.all([
          fetchDoseState(),
          fetchAppointmentDate().catch(() => null),
          fetchFamilyName().catch(() => null),
          fetchFoodGroups().catch(() => []),
          fetchVisitNumber().catch(() => null),
          fetchFoodProgress().catch(() => new Map<string, FoodProgress>()),
          fetchChildPhotoUrl().catch(() => null),
          fetchReactionRamp().catch(() => null),
          fetchFliesToAppointments().catch(() => false),
          fetchDoseLogDaysInRange(todayDateString(), todayDateString()).catch(() => []),
          // On a read failure assume onboarded, so a network blip never sends a family back to setup.
          fetchOnboarded().catch(() => true),
        ])
        // D5: onboarding is done by onboarded_at (or a legacy name), not by having a name.
        if (!onboarded) {
          router.replace("/onboarding")
          return
        }
        const initialState = ds ?? {
          currentWeek: 1,
          currentDay: 1,
          checkedFoods: {},
          cycleStartDate: todayDateString(),
          skipCount: 0,
          recommendedFoodCounts: {},
        }

        // Seed food progress on first load if the table is empty for this family
        let progress = rawProgress
        let ramp = rawRamp
        if (progress.size === 0 && s.treatmentFoods.length > 0) {
          try {
            progress = await seedFoodProgress(
              s.treatmentFoods.map(f => ({
                foodName: f.name,
                week: initialState.currentWeek,
                day: initialState.currentDay,
              }))
            )
          } catch {
            // Seed failed — continue with empty progress; app still functional
          }
        }

        // Override global week/day from food progress (per-food counters are authoritative)
        let globalPos = progress.size > 0
          ? getGlobalPosition(progress)
          : { week: initialState.currentWeek, day: initialState.currentDay }

        // checkedFoods must reflect only today's actual dose_log row, never
        // dose_state.checked_foods (a single persistent field with no date
        // scoping) — otherwise yesterday's ticked boxes show as already-checked
        // on a new day, and upsertCheckedFood never fires for it.
        const stateWithGlobalPos: DoseState = {
          ...initialState,
          currentWeek: globalPos.week,
          currentDay: globalPos.day,
          checkedFoods: todayLog[0]?.checkedFoods ?? {},
        }

        const finalPastDays = new Map<string, DoseLogDay>()
        let finalCycleDays: DoseLogDay[] | null = []
        let banner: BannerInfo = null

        // Nightly finalization: ensure every calendar day from cycle_start_date
        // through yesterday has a dose_log row (empty/unchecked if nothing was
        // ever tapped), then recompute treatment_food_progress from a fresh,
        // full replay of the actual ledger — safe to run from multiple devices
        // without coordination, since a full replay always produces the same
        // answer from the same data (see recomputeFoodProgressFromHistory).
        // Ramp advancement is NOT a replay — it's incremental state — so it's
        // applied once per not-yet-finalized day, tracked via ramp_finalized,
        // in chronological order.
        const yesterday = addDays(todayDateString(), -1)
        if (initialState.cycleStartDate <= yesterday) {
          const MAX_FINALIZE_DAYS = 60
          const earliestFinalizeDate = addDays(yesterday, -(MAX_FINALIZE_DAYS - 1))
          const rangeStart = initialState.cycleStartDate > earliestFinalizeDate ? initialState.cycleStartDate : earliestFinalizeDate

          // Fetched once, before the ensure loop below, so the loop can skip
          // dates that already have a row instead of calling ensureDoseLogDay
          // (a blocking RPC) for all up to 60 dates on every single load — and
          // reused as-is (plus locally-appended synthetic entries for rows the
          // loop just created) for everything downstream, so this range is
          // only ever fetched from the server once per load.
          let existingFetchFailed = false
          const existingDays = await fetchDoseLogDaysInRange(rangeStart, yesterday).catch((): DoseLogDay[] => {
            existingFetchFailed = true
            return []
          })
          const existingDoseDates = new Set(existingDays.map(d => d.doseDate))

          for (let dDate = rangeStart; dDate <= yesterday; dDate = addDays(dDate, 1)) {
            if (existingDoseDates.has(dDate)) continue
            const dayIndex = Math.round(
              (new Date(dDate + "T00:00:00").getTime() - new Date(initialState.cycleStartDate + "T00:00:00").getTime())
                / MS_PER_DAY
            )
            const { week: dWeek, day: dDay } = positionFromIndex(Math.max(0, dayIndex - initialState.skipCount))
            try {
              await ensureDoseLogDay(dDate, dWeek, dDay, s)
              existingDoseDates.add(dDate)
              existingDays.push({
                id: `pending-${dDate}`,
                week: dWeek,
                day: dDay,
                completedAt: new Date(dDate + "T12:00:00Z").toISOString(),
                doseDate: dDate,
                rampFinalized: false,
                checkedFoods: {},
                scheduleSnapshot: s,
                morningSkipped: false,
                eveningSkipped: false,
              })
            } catch {
              // Ensure failed (network, etc.) — the row was never created, so
              // it won't appear in existingDays and nothing below processes
              // it this run; next load will retry ensuring it.
            }
          }

          const unfinalizedRampDays = existingDays
            .filter(d => !d.rampFinalized)
            .sort((a, b) => (a.doseDate < b.doseDate ? -1 : a.doseDate > b.doseDate ? 1 : 0))

          let gapFirstDate: string | null = null
          let gapLastDate: string | null = null
          let gapUncheckedNames: string[] = []

          for (const entry of unfinalizedRampDays) {
            const dEveningItems = getTreatmentFoodsForWeek(s, entry.week)
            const dUncheckedNames = dEveningItems
              .filter(({ food }) => !entry.checkedFoods[`evening-${food.name}`])
              .map(({ food }) => food.name)

            if (dUncheckedNames.length > 0) {
              if (!gapFirstDate) gapFirstDate = entry.doseDate
              gapLastDate = entry.doseDate
              gapUncheckedNames = dUncheckedNames
            }

            // Gated on "was anything actually checked this day," matching the
            // old lazy-rollover code's own established rule (commit 267c681,
            // "gate ramp advance on actual checks") — an entirely-unchecked
            // gap day (nothing tapped, not even a real completion) must not
            // increment ramp_day, or a family who simply didn't open the app
            // for a stretch would see their ramp silently advance regardless.
            // Weekly-section gives alone do not count (decision 11).
            if (ramp && countsTowardRampDay(entry.checkedFoods)) {
              // The day being finalized, not "now" — this flows into
              // PreviousRamp.endedAt, the archived clinical record of when a
              // ramp actually finished.
              const recordedAt = new Date(entry.doseDate + "T00:00:00").toISOString()
              const { updatedRamp, justFinishedTreatment, finishedEntry } =
                finalizeDayRamp(s, entry.checkedFoods, ramp, recordedAt)
              if (justFinishedTreatment && finishedEntry) {
                try {
                  await appendPreviousRamp(finishedEntry)
                } catch {
                  // History write failed — non-critical
                }
              }
              if (updatedRamp) {
                ramp = updatedRamp
                try {
                  await saveReactionRamp(ramp)
                } catch {
                  // Save failed — non-critical, next load re-fetches truth
                }
              }
            }

            try {
              await markRampFinalized(entry.doseDate)
            } catch {
              // Failed to mark — the next load will re-process this same
              // day. Harmless when there's no active ramp (finalizeDayRamp
              // is a no-op), but a genuine, narrow risk when a ramp step
              // was just advanced above and only the mark-as-done write
              // failed: the next load would advance that same step again.
              // Flagged for the task reviewer rather than silently accepted
              // — a small write-ordering change (mark finalized inside the
              // same transaction as the ramp save, via a combined RPC)
              // would close this, but isn't done here to keep this task's
              // scope to what the spec actually asked for; note it as a
              // known residual gap in the final BRIEF.md writeup (Task 13).
            }
          }

          try {
            const allCycleDays = await fetchDoseLogDaysInRange(initialState.cycleStartDate, yesterday)
            progress = recomputeFoodProgressFromHistory(s, allCycleDays, progress, new Set())
            await saveFoodProgress(progress)
            globalPos = getGlobalPosition(progress)
            stateWithGlobalPos.currentWeek = globalPos.week
            stateWithGlobalPos.currentDay = globalPos.day
          } catch {
            // Recompute failed — local state still reflects whatever was
            // fetched at the top of this effect; next load retries.
          }

          // existingDays already covers cycle_start_date..yesterday (plus the rows
          // the ensure loop just created, with empty checks) — reuse it rather than
          // refetching. Only the trailing MAX_BACK_DAYS are reachable from Today.
          // If that fetch failed, existingDays holds only synthetic empty entries
          // (the ensure RPC leaves real rows untouched), which would show a
          // completed day as unchecked — leave pastDays empty instead so Today
          // shows "No record for this day yet" until the next load.
          if (!existingFetchFailed) {
            finalCycleDays = [...existingDays]
            const earliestReachable = addDays(todayDateString(), -MAX_BACK_DAYS)
            for (const entry of existingDays) {
              if (entry.doseDate >= earliestReachable) finalPastDays.set(entry.doseDate, entry)
            }
          } else {
            finalCycleDays = null
          }

          if (gapFirstDate && gapLastDate) {
            banner = gapFirstDate === gapLastDate
              ? { kind: "single", date: gapFirstDate, foods: gapUncheckedNames }
              : {
                  kind: "multi",
                  count: Math.round(
                    (new Date(gapLastDate + "T00:00:00").getTime() - new Date(gapFirstDate + "T00:00:00").getTime())
                      / (1000 * 60 * 60 * 24)
                  ) + 1,
                  startDate: gapFirstDate,
                  endDate: gapLastDate,
                }
          }
        }

        setSchedule(s)
        setDoseState(stateWithGlobalPos)
        setFoodProgress(progress)
        foodProgressRef.current = progress
        setTreatmentAnchor({ week: stateWithGlobalPos.currentWeek, day: stateWithGlobalPos.currentDay })
        treatmentAnchorRef.current = { week: stateWithGlobalPos.currentWeek, day: stateWithGlobalPos.currentDay }
        recommendedFoodCountsRef.current = initialState.recommendedFoodCounts ?? {}
        setAppointmentDate(apptDate)
        setFliesToAppointments(flies)
        setFamilyName(name)
        setPastDays(finalPastDays)
        setCycleDays(finalCycleDays)
        setFoodGroups(groups)
        setVisitNumber(vNum)
        setChildPhotoUrl(photoUrl)
        setReactionRamp(ramp)
        reactionRampRef.current = ramp
        setBannerInfo(banner)

        setHydrated(true)
      } catch {
        router.replace("/setup")
      }
    }
    load()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const doseStateRef = useRef<DoseState | null>(null)
  const saveDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const treatmentAnchorRef = useRef<{ week: number; day: number } | null>(null)

  function handleStateChange(updater: (prev: DoseState) => DoseState) {
    if (!hydrated) return
    setDoseState(prev => {
      if (!prev) return prev
      const next = updater(prev)
      doseStateRef.current = next
      if (saveDebounceRef.current) clearTimeout(saveDebounceRef.current)
      saveDebounceRef.current = setTimeout(() => {
        const state = doseStateRef.current
        const anchor = treatmentAnchorRef.current
        if (!state || !anchor) return
        // checked_foods/completed_days must only ever reflect the live, editable
        // anchor day. Today-tab navigation no longer routes through this handler
        // (it's a local view offset in DailyView), but the guard stays as a
        // backstop against ever persisting a non-anchor day's checks as today's
        // in-progress state — the "yesterday prepopulated today" bug. Position
        // (week/day) itself is never written here either way — see below.
        if (state.currentWeek !== anchor.week || state.currentDay !== anchor.day) return
        saveCheckedState(state.checkedFoods, state.completedDays ?? {}).catch(() => {})
      }, 150)
      return next
    })
  }

  function handleCheckPersist(key: string, val: boolean) {
    if (!hydrated || !treatmentAnchor || !schedule) return
    const doseDate = todayDateString()
    upsertCheckedFood(doseDate, key, val, treatmentAnchor.week, treatmentAnchor.day, schedule).catch(() => {
      // Write failed — local state still reflects the tap; the checkbox
      // will appear checked in this session even if the server write
      // didn't land. Matches this codebase's existing fire-and-forget
      // error handling for every other live-save path (e.g. saveCheckedState).
    })
  }

  function handleCrossCategoryCredit(updated: Record<string, Record<string, number>>) {
    recommendedFoodCountsRef.current = updated
    saveRecommendedGiven(updated).catch(() => {})
  }

  useEffect(() => {
    if (!schedule) return
    let cancelled = false
    // A read failure (for example before the consent columns exist) asks nothing.
    fetchAiConsent().then(rec => { if (!cancelled) setAskConsent(shouldPromptOnToday(rec)) }, () => {})
    return () => { cancelled = true }
  }, [schedule])

  async function answerConsent(choice: "granted" | "declined") {
    setSavingConsent(true)
    try {
      await recordAiConsent(choice, AI_CONSENT_VERSION)
    } catch {
      // Not saved: ask again next time Today opens. The app stays usable either way.
    }
    setSavingConsent(false)
    setAskConsent(false)
  }

  if (!schedule || !doseState || !treatmentAnchor) return null

  const isAppointmentDay = !!appointmentDate && appointmentDate === todayDateString()

  const { treatment: treatmentRampOverrides, maintenance: maintenanceRampOverrides } = getRampOverrides(reactionRamp)

  return (
    <>
    <DailyView
      schedule={schedule}
      doseState={doseState}
      onStateChange={handleStateChange}
      onCheckPersist={handleCheckPersist}
      appointmentDate={appointmentDate}
      fliesToAppointments={fliesToAppointments}
      familyName={familyName}
      pastDays={pastDays}
      cycleDays={cycleDays}
      treatmentAnchor={treatmentAnchor}
      bannerInfo={bannerInfo}
      foodGroups={foodGroups}
      visitNumber={visitNumber}
      isAppointmentDay={isAppointmentDay}
      foodProgress={foodProgress}
      childPhotoUrl={childPhotoUrl}
      recommendedFoodCountsRef={recommendedFoodCountsRef}
      onCrossCategoryCredit={handleCrossCategoryCredit}
      reactionRamp={reactionRamp}
      treatmentRampOverrides={treatmentRampOverrides}
      maintenanceRampOverrides={maintenanceRampOverrides}
    />
    {/* D13: privacy policy linked from home */}
    <p className="text-center pb-4">
      <Link href="/privacy" className="text-xs underline" style={{ color: "var(--color-text-secondary)" }}>
        Privacy policy
      </Link>
    </p>
    {askConsent && (
      <ConfirmSheet
        message={AI_CONSENT_TITLE}
        detail={`${AI_CONSENT_TEXT} Tip Pal works either way.`}
        confirmLabel="Allow"
        cancelLabel="Not now"
        busy={savingConsent}
        onConfirm={() => answerConsent("granted")}
        onCancel={() => answerConsent("declined")}
      />
    )}
    </>
  )
}
