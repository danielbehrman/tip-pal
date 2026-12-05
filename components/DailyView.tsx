"use client"

import { useState, type RefObject } from "react"
import { ParsedSchedule, DoseState, FoodGroup, FoodProgress, ReactionRamp, RampDoseOverride } from "@/lib/types"
import { getTotalTreatmentWeeks, calculateBufferFromProgress, getVisitIndex, applyCrossCategoryCredit, treatmentRampDone, todayDateString, resolveDayView, dayNavBounds, getWeekWindow, getWeeklyFoodStatus } from "@/lib/schedule"
import { fetchDoseLogDaysInRange } from "@/lib/supabase"
import MorningSection from "./MorningSection"
import WeeklyFoodsSection, { WeeklySectionStatus } from "./WeeklyFoodsSection"
import EveningSection from "./EveningSection"
import DayEditor from "./DayEditor"
import { DoseLogDay } from "@/lib/types"
import Link from "next/link"
import { formatVisit, upcomingVisitLabel } from "@/lib/visitNumber"

interface DailyViewProps {
  schedule: ParsedSchedule
  doseState: DoseState
  onStateChange: (updater: (prev: DoseState) => DoseState) => void
  onCheckPersist: (key: string, val: boolean) => void
  appointmentDate: string | null
  fliesToAppointments: boolean
  familyName: string | null
  pastDays: Map<string, DoseLogDay>
  /** All fetched rows for this cycle (for the weekly week window). null = fetch failed. */
  cycleDays: DoseLogDay[] | null
  treatmentAnchor: { week: number; day: number }
  bannerInfo:
    | { kind: "single"; date: string; foods: string[] }
    | { kind: "multi"; count: number; startDate: string; endDate: string }
    | null
  foodGroups: FoodGroup[]
  visitNumber: string | null
  isAppointmentDay: boolean
  foodProgress: Map<string, FoodProgress>
  childPhotoUrl: string | null
  // Ref, not a value prop: FoodGroupRow's bulk group-check fires multiple onCheck
  // calls synchronously in one tick, before any re-render. Reading a plain prop
  // would have every call in that batch compute credit against the same stale
  // snapshot, silently dropping all but the last member's delta. The ref is
  // mutated synchronously by onCrossCategoryCredit, so each subsequent call in
  // the same batch sees the previous call's update.
  recommendedFoodCountsRef: RefObject<Record<string, Record<string, number>>>
  onCrossCategoryCredit: (updated: Record<string, Record<string, number>>) => void
  reactionRamp: ReactionRamp | null
  treatmentRampOverrides: Map<string, RampDoseOverride>
  maintenanceRampOverrides: Map<string, RampDoseOverride>
}

function formatDateLabel(date: Date): string {
  return date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })
}

function getDaysToAppointment(appointmentDate: string | null): number | null {
  if (!appointmentDate) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const appt = new Date(appointmentDate + "T00:00:00")
  const diff = Math.round((appt.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  return diff > 0 ? diff : null
}

const CIRCUMFERENCE = 2 * Math.PI * 26 // ≈ 163.4

function getBufferInfoCopy(fliesToAppointments: boolean): string {
  const base =
    "Buffer days are the days between completing your final week of dosing and your next clinic appointment. " +
    "Your program requires at least 7 days on the final week's dose before your visit. " +
    "Buffer days show how much cushion you have — so you know you're on track. " +
    "Note: The day of your appointment"
  return fliesToAppointments
    ? base + " and the day before (for travel) are not counted as buffer days."
    : base + " is not counted as a buffer day."
}

export default function DailyView({
  schedule,
  doseState,
  onStateChange,
  onCheckPersist,
  appointmentDate,
  fliesToAppointments,
  familyName,
  pastDays,
  cycleDays,
  treatmentAnchor,
  bannerInfo,
  foodGroups,
  visitNumber,
  isAppointmentDay,
  foodProgress,
  childPhotoUrl,
  recommendedFoodCountsRef,
  onCrossCategoryCredit,
  reactionRamp,
  treatmentRampOverrides,
  maintenanceRampOverrides,
}: DailyViewProps) {
  const [infoSheetOpen, setInfoSheetOpen] = useState(false)
  const [editingEntry, setEditingEntry] = useState<DoseLogDay | null>(null)
  const [editorLoading, setEditorLoading] = useState(false)
  const [editorError, setEditorError] = useState<string | null>(null)
  // Calendar days from today: 0 = today, negative = past, +1 = upcoming preview.
  const [viewOffset, setViewOffset] = useState(0)
  const { currentWeek, currentDay, checkedFoods, cycleStartDate } = doseState

  const totalTreatmentWeeks = getTotalTreatmentWeeks(schedule)

  let slowestCompletedDays = 0
  if (foodProgress.size > 0) {
    let minIdx = Infinity
    for (const fp of foodProgress.values()) {
      const idx = (fp.week - 1) * 7 + (fp.day - 1)
      if (idx < minIdx) {
        minIdx = idx
        slowestCompletedDays = fp.completedDays
      }
    }
  }

  const bufferResult = calculateBufferFromProgress(
    appointmentDate,
    totalTreatmentWeeks,
    doseState.currentWeek,
    slowestCompletedDays,
    fliesToAppointments
  )

  const bufferDisplay =
    bufferResult.kind === "days" ? `${bufferResult.count}` :
    bufferResult.kind === "behind" ? `-${bufferResult.count}` :
    "—"


  // Visit ring — minimum 10% arc when progress > 0 so it's always visible
  const visitIdx = getVisitIndex(visitNumber)
  const visitProgress = visitIdx / 25
  const arcFraction = visitProgress > 0 ? Math.max(visitProgress, 0.1) : 0
  const strokeDashoffset = CIRCUMFERENCE * (1 - arcFraction)

  // Appointment bubble
  const daysToAppt = getDaysToAppointment(appointmentDate)

  const today = todayDateString()
  const view = resolveDayView(viewOffset, today, treatmentAnchor, pastDays, schedule)
  const { leftDisabled, rightDisabled } = dayNavBounds(viewOffset, today, cycleStartDate)
  const isFutureDay = view.kind === "upcoming"
  const isCurrentTreatmentDay = view.kind === "today"
  const isPastDay = view.kind === "past"
  const isSkipped = view.kind === "past" && view.status === "treatment-missed"

  // What the body renders. Today is live, editable state; a past day is a
  // read-only snapshot of that date's dose_log row, shown against the
  // schedule and treatment week it was actually dosed under (same as
  // DayEditor/History); the upcoming preview is the next position, unchecked.
  const pastEntry = view.kind === "past" ? view.entry : null
  const viewSchedule = pastEntry?.scheduleSnapshot ?? schedule
  const viewWeek = view.kind === "past" ? (pastEntry?.week ?? currentWeek) : view.week
  const viewChecked = view.kind === "today" ? checkedFoods : (pastEntry?.checkedFoods ?? {})
  // Per-food progress and ramp overrides describe *today's* doses — for any
  // other day, fall back to the plain schedule dose for that day's week.
  const viewFoodProgress = view.kind === "today" ? foodProgress : new Map<string, FoodProgress>()
  const viewTreatmentOverrides = view.kind === "today" ? treatmentRampOverrides : new Map<string, RampDoseOverride>()
  const viewMaintenanceOverrides = view.kind === "today" ? maintenanceRampOverrides : new Map<string, RampDoseOverride>()
  // Weekly foods: today overlays its live checks onto the fetched rows (which
  // stop at yesterday); a past day uses its own row's week; Upcoming has no status.
  let weeklyStatus: WeeklySectionStatus = { kind: "none" }
  if (view.kind !== "upcoming") {
    if (cycleDays === null) {
      weeklyStatus = { kind: "error" }
    } else {
      const targetWeek = view.kind === "today" ? treatmentAnchor.week : pastEntry?.week
      if (targetWeek !== undefined) {
        const rows: DoseLogDay[] = view.kind === "today"
          ? [
              ...cycleDays.filter(d => d.doseDate !== today),
              {
                id: "today",
                week: treatmentAnchor.week,
                day: treatmentAnchor.day,
                completedAt: new Date().toISOString(),
                doseDate: today,
                rampFinalized: false,
                checkedFoods,
                scheduleSnapshot: schedule,
                morningSkipped: false,
                eveningSkipped: false,
              },
            ]
          : cycleDays
        const weekWindow = getWeekWindow(rows, view.date, targetWeek, cycleStartDate)
        const targetDay = view.kind === "today" ? treatmentAnchor.day : (pastEntry?.day ?? null)
        weeklyStatus = { kind: "ok", status: getWeeklyFoodStatus(weekWindow, schedule.weeklyFoods, view.date, targetDay) }
      }
    }
  }

  function handleNavigate(delta: number) {
    if (delta < 0 && leftDisabled) return
    if (delta > 0 && rightDisabled) return
    setEditorError(null)
    setViewOffset(o => o + delta)
  }

  function handleCheck(key: string, val: boolean) {
    onStateChange(prev => ({ ...prev, checkedFoods: { ...prev.checkedFoods, [key]: val } }))
    onCheckPersist(key, val)

    const wasChecked = !!checkedFoods[key]
    const updatedCounts = applyCrossCategoryCredit(
      schedule.recommendedFoods ?? [],
      recommendedFoodCountsRef.current,
      String(treatmentAnchor.week),
      key,
      val,
      wasChecked
    )
    if (updatedCounts) onCrossCategoryCredit(updatedCounts)
  }

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--color-bg)" }}>
      {/* Orange header */}
      <header style={{ background: "var(--color-primary)", paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div className="px-4 pt-5 pb-3 flex items-center gap-3">
          {/* Avatar with SVG progress ring */}
          <div className="relative flex-shrink-0" style={{ width: 58, height: 58 }}>
            <svg width="58" height="58" viewBox="0 0 58 58" style={{ position: "absolute", inset: 0 }}>
              <circle
                cx="29" cy="29" r="26"
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="5"
              />
              <circle
                cx="29" cy="29" r="26"
                fill="none"
                strokeLinecap="round"
                strokeDasharray={`${CIRCUMFERENCE}`}
                strokeDashoffset={`${strokeDashoffset}`}
                transform="rotate(-90 29 29)"
                style={{ stroke: "var(--color-ring-new)", strokeWidth: 5 }}
              />
            </svg>
            {/* Avatar inner — child photo or emoji fallback */}
            {childPhotoUrl ? (
              <div
                className="absolute rounded-full overflow-hidden"
                style={{ inset: 6 }}
              >
                <img
                  src={childPhotoUrl}
                  alt="Child"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
            ) : (
              <div
                className="absolute rounded-full flex items-center justify-center"
                style={{ inset: 6, background: "var(--color-primary-light)", fontSize: 20 }}
              >
                🧒
              </div>
            )}
          </div>

          {/* Text stack */}
          <div className="flex-1 min-w-0">
            {familyName && (
              <p className="text-xs" style={{ color: "rgba(255,255,255,0.85)" }}>
                {familyName}&apos;s Tip Pal
              </p>
            )}
            <p className="font-semibold text-white" style={{ fontSize: 15 }}>
              {upcomingVisitLabel(visitNumber) ? `${upcomingVisitLabel(visitNumber)} · ` : ""}Week {treatmentAnchor.week}, Day {treatmentAnchor.day}
            </p>
            {daysToAppt !== null && (
              <span
                className="inline-block text-white mt-0.5"
                style={{
                  background: "rgba(255,255,255,0.20)",
                  borderRadius: 9999,
                  padding: "3px 10px",
                  fontSize: 11,
                  fontWeight: 400,
                }}
              >
                {daysToAppt} days to appointment
              </span>
            )}
          </div>
        </div>

        {/* Buffer days row */}
        <div
          className="flex items-center"
          style={{ padding: "2px 16px 12px" }}
        >
          <span style={{ fontSize: 14, fontWeight: 400, color: "rgba(255,255,255,0.85)" }}>
            Buffer days
          </span>
          <span className="ml-1" style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>
            {bufferDisplay}
          </span>
          <button
            className="ml-auto flex items-center justify-center italic"
            style={{
              width: 18,
              height: 18,
              border: "1.5px solid rgba(255,255,255,0.5)",
              borderRadius: "50%",
              fontSize: 10,
              color: "#fff",
              fontFamily: "serif",
              background: "transparent",
            }}
            onClick={() => setInfoSheetOpen(true)}
            aria-label="Buffer days info"
          >
            i
          </button>
        </div>
      </header>

      {/* Day navigator strip */}
      <div
        className="flex items-center justify-between px-4"
        style={{
          background: "var(--color-bg-secondary)",
          borderBottom: "0.5px solid var(--color-primary-border)",
          minHeight: 52,
        }}
      >
        <button
          onClick={() => handleNavigate(-1)}
          disabled={leftDisabled}
          style={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            background: "#fff",
            border: "0.5px solid var(--color-primary-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: leftDisabled ? 0.3 : 1,
          }}
          aria-label="Previous day"
        >
          <svg width="8" height="13" viewBox="0 0 8 13" fill="none">
            <path d="M7 1L1 6.5L7 12" stroke="var(--color-text-primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <button
          type="button"
          className="text-center"
          disabled={!isPastDay || editorLoading}
          onClick={async () => {
            if (view.kind !== "past") return
            setEditorError(null)
            setEditorLoading(true)
            try {
              // Same dose_date the body is showing — label, checks and editor
              // all resolve the same row.
              const [day] = await fetchDoseLogDaysInRange(view.date, view.date)
              if (day) setEditingEntry(day)
              else setEditorError("Couldn't load that day — please try again")
            } catch {
              setEditorError("Couldn't load that day — please try again")
            } finally {
              setEditorLoading(false)
            }
          }}
        >
          <p className="font-medium" style={{ fontSize: 13, color: "var(--color-text-primary)" }}>
            {view.kind === "upcoming"
              ? "Upcoming"
              : formatDateLabel(new Date(view.date + "T00:00:00"))}
          </p>
          {view.kind === "today" && (
            <p style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Today</p>
          )}
          {view.kind === "upcoming" && (
            <p style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Week {view.week} · Day {view.day}</p>
          )}
          {isPastDay && (
            <p style={{ fontSize: 10, color: "var(--color-primary-mid)" }}>
              {editorLoading ? "Loading…" : isSkipped ? "Skipped · Tap to edit" : "Tap to edit"}
            </p>
          )}
          {editorError && <p style={{ fontSize: 10, color: "#dc2626" }}>{editorError}</p>}
        </button>

        <button
          onClick={() => handleNavigate(1)}
          disabled={rightDisabled}
          style={{
            width: 28,
            height: 28,
            borderRadius: "50%",
            background: "#fff",
            border: "0.5px solid var(--color-primary-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            opacity: rightDisabled ? 0.3 : 1,
          }}
          aria-label="Next day"
        >
          <svg width="8" height="13" viewBox="0 0 8 13" fill="none">
            <path d="M1 1L7 6.5L1 12" stroke="var(--color-text-primary)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 px-4 pt-4 pb-24">
        {reactionRamp?.active && !treatmentRampDone(reactionRamp) && (
          <div
            className="mb-4 px-4 py-3 rounded-xl flex items-center justify-between"
            style={{ background: "#fff8e1", border: "0.5px solid #ffe082" }}
          >
            <p className="text-sm font-medium" style={{ color: "#795548" }}>
              Reaction Ramp · Day {reactionRamp.rampDay}
            </p>
            <Link href="/reaction-ramp" className="text-sm font-semibold underline" style={{ color: "#795548" }}>
              Edit
            </Link>
          </div>
        )}

        {bannerInfo && isCurrentTreatmentDay && (
          <div
            className="mb-4 px-4 py-3 rounded-xl"
            style={{ background: "#fff8e1", border: "0.5px solid #ffe082" }}
          >
            <p className="text-sm font-medium" style={{ color: "#795548" }}>
              {bannerInfo.kind === "single"
                ? `${formatDateLabel(new Date(bannerInfo.date + "T00:00:00"))} wasn't logged — ${bannerInfo.foods.join(", ")} weren't given.`
                : `${bannerInfo.count} days weren't logged (${formatDateLabel(new Date(bannerInfo.startDate + "T00:00:00"))}–${formatDateLabel(new Date(bannerInfo.endDate + "T00:00:00"))}). Only your current position is tracked going forward.`}
              {" "}If that's wrong,{" "}
              <Link href="/history" className="underline font-semibold">
                open History
              </Link>{" "}
              and edit that day — each food can only be corrected on the specific day it's frozen at.
            </p>
          </div>
        )}

        {isAppointmentDay && isCurrentTreatmentDay ? (
          <div
            className="rounded-xl px-4 py-6 mb-4 flex flex-col gap-3"
            style={{ background: "#e8f4fd", border: "0.5px solid #bdddf5" }}
          >
            <div>
              <p className="text-base font-semibold" style={{ color: "#1a5276" }}>
                {visitNumber?.trim() ? `Today is ${formatVisit(visitNumber)}.` : "Today is your appointment."}
              </p>
              <p className="text-sm mt-1" style={{ color: "#2980b9" }}>
                When you&apos;re ready, start your new food cycle to load your updated schedule.
              </p>
            </div>
            <Link
              href="/new-cycle"
              className="block text-center w-full py-3 text-white text-sm font-semibold rounded-[16px]"
              style={{ background: "var(--color-primary-mid)" }}
            >
              Start new food cycle
            </Link>
          </div>
        ) : (
          view.kind === "past" && !pastEntry ? (
            <div className="px-4 py-3 rounded-xl" style={{ background: "var(--color-bg-secondary)" }}>
              <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
                No record for this day yet — reopen the app to load it.
              </p>
            </div>
          ) : (
            <>
              <MorningSection
                schedule={viewSchedule}
                checkedFoods={viewChecked}
                onCheck={handleCheck}
                isFutureDay={isFutureDay}
                isPastDay={isPastDay}
                foodGroups={foodGroups}
                maintenanceRampOverrides={viewMaintenanceOverrides}
                weeklySection={
                  <WeeklyFoodsSection
                    weeklyFoods={schedule.weeklyFoods}
                    foodGroups={foodGroups}
                    checkedFoods={viewChecked}
                    targetDate={view.kind === "upcoming" ? null : view.date}
                    status={weeklyStatus}
                    disabled={isFutureDay || isPastDay}
                    showBehind={view.kind === "today"}
                    onCheck={handleCheck}
                  />
                }
              />
              <EveningSection
                schedule={viewSchedule}
                currentWeek={viewWeek}
                checkedFoods={viewChecked}
                onCheck={handleCheck}
                isFutureDay={isFutureDay}
                isPastDay={isPastDay}
                isCurrentTreatmentDay={isCurrentTreatmentDay}
                isSkipped={isSkipped}
                foodProgress={viewFoodProgress}
                treatmentRampOverrides={viewTreatmentOverrides}
              />
            </>
          )
        )}
      </div>

      {/* ⓘ info sheet overlay */}
      {infoSheetOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end"
          style={{ background: "rgba(0,0,0,0.3)" }}
          onClick={() => setInfoSheetOpen(false)}
        >
          <div
            className="w-full mx-auto rounded-t-2xl px-6 pt-6 pb-10 shadow-xl"
            style={{ maxWidth: 430, background: "#fff" }}
            onClick={e => e.stopPropagation()}
          >
            <p className="text-sm leading-relaxed" style={{ color: "var(--color-text-primary)" }}>
              {getBufferInfoCopy(fliesToAppointments)}
            </p>
            <button
              className="mt-5 w-full py-3 rounded-xl text-sm font-medium"
              style={{ background: "var(--color-bg-secondary)", color: "var(--color-text-primary)" }}
              onClick={() => setInfoSheetOpen(false)}
            >
              Done
            </button>
          </div>
        </div>
      )}

      {editingEntry && (
        <DayEditor
          entry={editingEntry}
          fallbackSchedule={schedule}
          onClose={() => setEditingEntry(null)}
          onSaved={() => { setEditingEntry(null); window.location.reload() }}
          foodGroups={foodGroups}
        />
      )}
    </div>
  )
}
