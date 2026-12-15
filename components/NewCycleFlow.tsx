"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { FoodGroup, ParsedSchedule } from "@/lib/types"
import {
  fetchSchedule,
  fetchChildPhotoUrl,
  fetchFliesToAppointments,
  fetchFoodGroups,
  fetchVisitNumber,
  fetchFamilyName,
  archiveAndStartNewCycle,
  getSession,
  seedFoodProgress,
  clearFoodProgress,
  fetchDoseState,
  saveDoseState,
} from "@/lib/supabase"
import { getVisitIndex, calculateBufferFromProgress, getGlobalPosition, cycleStartDateForPosition } from "@/lib/schedule"
import FoodPositionStepper, { FoodPositionEntry } from "@/components/FoodPositionStepper"
import { resolveUpcomingVisit, formatVisit } from "@/lib/visitNumber"
import { pruneGroups, groupRemovalMessage } from "@/lib/groups"
import PlanParser from "@/components/PlanParser"
import { compareMedications, defaultMedChoices, resolveMedications, medLine, MedRow } from "@/lib/medications"

type View = "confirm" | "paste" | "loading" | "review" | "confirming" | "position" | "success" | "error"

const RADIUS = 50
const CIRCUM = 2 * Math.PI * RADIUS

function foodNamesMatch(a: string, b: string): boolean {
  if (a === b) return true
  const na = a.trim().toLowerCase()
  const nb = b.trim().toLowerCase()
  return na === nb || na.startsWith(nb + " ") || nb.startsWith(na + " ")
}

function formatVisitLabel(vn: string | null | undefined): string {
  if (!vn) return "—"
  const asNum = parseInt(vn.trim(), 10)
  if (!isNaN(asNum) && asNum.toString() === vn.trim()) return `Visit ${vn}`
  return vn
}

function getMaxWeek(schedule: ParsedSchedule): number {
  const weeks = schedule.treatmentFoods.flatMap(f => f.weeks.map(w => w.week))
  return weeks.length ? Math.max(...weeks) : 0
}

function DiffBadge({ kind, detail }: { kind: "new" | "updated" | "removed" | "kept"; detail?: string }) {
  if (kind === "new")
    return <span className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0" style={{ background: "#dcfce7", color: "#166534" }}>New</span>
  if (kind === "updated")
    return <span className="text-xs font-semibold px-2 py-0.5 rounded-full shrink-0" style={{ background: "#dbeafe", color: "#1e40af" }}>Updated</span>
  if (kind === "removed")
    return (
      <div className="flex flex-col items-end gap-0.5 shrink-0">
        <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: "#fee2e2", color: "#991b1b" }}>Removed</span>
        {detail && <span className="text-xs" style={{ color: "var(--color-text-muted)" }}>{detail}</span>}
      </div>
    )
  return <span className="text-xs shrink-0" style={{ color: "var(--color-text-secondary)" }}>Kept</span>
}

export default function NewCycleFlow({ variant }: { variant: "new-cycle" | "re-parse" }) {
  const router = useRouter()
  const [view, setView] = useState<View>("confirm")
  const [knownNames, setKnownNames] = useState<string[]>([])
  const [currentSchedule, setCurrentSchedule] = useState<ParsedSchedule | null>(null)
  const [parsedSchedule, setParsedSchedule] = useState<ParsedSchedule | null>(null)
  const [appointmentDate, setAppointmentDate] = useState("")
  const [fliesToAppointments, setFliesToAppointments] = useState(false)
  const [childPhotoUrl, setChildPhotoUrl] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [ringAnimated, setRingAnimated] = useState(false)
  const [positionEntries, setPositionEntries] = useState<FoodPositionEntry[]>([])
  const [positionSaving, setPositionSaving] = useState(false)
  const [positionError, setPositionError] = useState<string | null>(null)
  // Slice 2a: the stored upcoming visit and groups, read before the reset.
  // storedGroups null means they could not be loaded, so confirm leaves them alone.
  const [previousVisit, setPreviousVisit] = useState<string | null>(null)
  const [storedGroups, setStoredGroups] = useState<FoodGroup[] | null>(null)
  // Build 6: if the stored visit could not be read, Confirm leaves visit_number unchanged.
  const [visitLoadFailed, setVisitLoadFailed] = useState(false)
  // Fix round bug 9: medications stay unless the user opts in to each change.
  const [medChoices, setMedChoices] = useState<Record<string, boolean>>({})

  useEffect(() => {
    async function init() {
      const session = await getSession()
      if (!session) { router.replace("/login"); return }
      const [s, photo, flies, visit, groups, name] = await Promise.all([
        fetchSchedule().catch(() => null),
        fetchChildPhotoUrl().catch(() => null),
        fetchFliesToAppointments().catch(() => false),
        fetchVisitNumber().then(v => ({ ok: true as const, v }), () => ({ ok: false as const })),
        fetchFoodGroups().catch(() => null),
        fetchFamilyName().catch(() => null),
      ])
      setKnownNames(name ? [name] : [])
      setCurrentSchedule(s)
      setPreviousVisit(visit.ok ? visit.v : null)
      setVisitLoadFailed(!visit.ok)
      setStoredGroups(groups)
      setChildPhotoUrl(photo)
      setFliesToAppointments(flies)
    }
    init()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (view !== "success") { setRingAnimated(false); return }
    const id = setTimeout(() => setRingAnimated(true), 100)
    return () => clearTimeout(id)
  }, [view])

  // D6, D7, D8: PlanParser filters, previews and sends; this receives the result.
  function handleParsed(schedule: ParsedSchedule) {
    setParsedSchedule(schedule)
    setAppointmentDate(schedule.appointmentDate ?? "")
    setMedChoices(defaultMedChoices(compareMedications(currentSchedule?.medications, schedule.medications)))
    setView("review")
  }

  // Slice 2a: one rule for Re-parse and New Cycle (both reset the cycle).
  const upcoming = parsedSchedule && !visitLoadFailed ? resolveUpcomingVisit(parsedSchedule.nextVisitNumber, previousVisit) : null
  const groupPrune = parsedSchedule && storedGroups ? pruneGroups(storedGroups, parsedSchedule) : null
  const medRows: MedRow[] = parsedSchedule ? compareMedications(currentSchedule?.medications, parsedSchedule.medications) : []

  async function handleConfirm() {
    if (!parsedSchedule) return
    setView("confirming")
    const toSave: ParsedSchedule = { ...parsedSchedule, medications: resolveMedications(medRows, medChoices) }
    try {
      await archiveAndStartNewCycle(
        currentSchedule,
        toSave,
        visitLoadFailed ? undefined : (upcoming?.value ?? null),
        appointmentDate || null,
        groupPrune ? groupPrune.kept : null
      )
      try {
        await clearFoodProgress()
      } catch {
        // Clear failed — seedFoodProgress's per-food upsert below will still overwrite
        // same-named carried-over foods; a food removed in the new schedule may remain
        // orphaned in this edge case. No retry surfaced here — low severity, see design doc.
      }
      if (parsedSchedule.treatmentFoods.length === 0) {
        setView("success")
      } else {
        setPositionEntries(parsedSchedule.treatmentFoods.map(f => ({ foodName: f.name, week: 1, day: 1 })))
        setView("position")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save new cycle")
      setView("error")
    }
  }

  function handlePositionChange(foodName: string, week: number, day: number) {
    setPositionEntries(prev => prev.map(e => (e.foodName === foodName ? { ...e, week, day } : e)))
  }

  async function handleConfirmPositions() {
    setPositionSaving(true)
    setPositionError(null)
    try {
      const seededProgress = await seedFoodProgress(positionEntries)
      const globalPos = getGlobalPosition(seededProgress)
      const existing = await fetchDoseState()
      if (existing) {
        await saveDoseState({
          ...existing,
          currentWeek: globalPos.week,
          currentDay: globalPos.day,
          cycleStartDate: cycleStartDateForPosition(globalPos.week, globalPos.day),
          skipCount: 0,
        })
      }
      setView("success")
    } catch (err) {
      setPositionError(err instanceof Error ? err.message : "Save failed — please try again")
    } finally {
      setPositionSaving(false)
    }
  }

  const newIdx = getVisitIndex(upcoming?.value ?? null)
  const oldIdx = getVisitIndex(previousVisit)
  const ghostOffset = CIRCUM * (1 - oldIdx / 25)
  const targetOffset = CIRCUM * (1 - newIdx / 25)
  const blueOffset = ringAnimated ? targetOffset : CIRCUM

  const bufferResult = parsedSchedule
    ? calculateBufferFromProgress(appointmentDate || null, getMaxWeek(parsedSchedule), 1, 0, fliesToAppointments)
    : { kind: "hidden" as const }
  const bufferText =
    bufferResult.kind === "days" ? `${bufferResult.count} buffer day${bufferResult.count !== 1 ? "s" : ""}`
    : bufferResult.kind === "behind" ? `${bufferResult.count} day${bufferResult.count !== 1 ? "s" : ""} behind`
    : "—"

  // Orange header (all steps)
  const introTitle = variant === "re-parse" ? "Re-parse schedule" : "New food cycle"
  const headerTitle =
    view === "review" || view === "confirming" ? "Review changes"
    : view === "position" ? "Starting positions"
    : view === "success" ? introTitle
    : introTitle

  const exitTarget: View | null =
    view === "paste" ? "confirm"
    : view === "review" ? "paste"
    : view === "error" ? "paste"
    : view === "position" ? "success"
    : null

  const showExitControl = view !== "success"
  const exitDisabled = view === "loading" || view === "confirming"

  function handleExit() {
    if (exitDisabled) return
    if (view === "confirm") { router.back(); return }
    if (exitTarget) setView(exitTarget)
  }

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--color-bg)" }}>
      {/* Header */}
      <header
        className="flex items-center justify-between px-4 pb-4"
        style={{ background: "var(--color-primary)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.25rem)" }}
      >
        {showExitControl ? (
          <button
            onClick={handleExit}
            disabled={exitDisabled}
            className="text-white text-lg disabled:opacity-40"
            aria-label={view === "confirm" ? "Cancel" : "Back"}
          >
            ‹
          </button>
        ) : (
          <div style={{ width: 24 }} />
        )}
        <div className="flex items-center gap-2">
          <div
            className="rounded-full overflow-hidden flex items-center justify-center shrink-0"
            style={{ width: 28, height: 28, background: "var(--color-primary-light)", fontSize: 14 }}
          >
            {childPhotoUrl ? (
              <img src={childPhotoUrl} alt="Child" className="w-full h-full object-cover" />
            ) : (
              "🧒"
            )}
          </div>
          <h1 className="text-xl font-semibold text-white">{headerTitle}</h1>
        </div>
        <div style={{ width: 50 }} />
      </header>

      {/* Step 1: Confirm */}
      {view === "confirm" && (
        <div className="px-4 pt-6 pb-24 flex flex-col gap-5">
          <div
            className="bg-white rounded-xl p-4"
            style={{ border: "0.5px solid var(--color-primary-border)" }}
          >
            {variant === "re-parse" && (
              <p className="text-sm font-medium mb-3" style={{ color: "#dc2626" }}>
                Only use this if the original parse was wrong and you need to start over. For correcting individual doses or foods, use Settings → Edit foods &amp; doses instead.
              </p>
            )}
            <p className="text-sm font-semibold mb-3" style={{ color: "var(--color-text-primary)" }}>
              What happens when you start a new cycle:
            </p>
            <ul className="flex flex-col gap-2">
              {[
                "All foods (treatment, maintenance, non-daily) are replaced with the new plan of care",
                "Position resets to Week 1, Day 1",
                "Your medications stay the same unless you change them on the review screen",
                "Your full dosing history is preserved",
                "Visit number updates to the new plan",
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span style={{ color: "var(--color-primary-mid)", fontWeight: 700, flexShrink: 0, lineHeight: "20px" }}>·</span>
                  <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={() => setView("paste")}
          >
            Continue
          </button>
        </div>
      )}

      {/* Step 2: Paste, preview and send (D6, D7, D8, D11) */}
      {view === "paste" && (
        <PlanParser
          heading="Paste your new dosing plan"
          knownNames={knownNames}
          onParsed={handleParsed}
          onManual={() => router.push("/edit-foods")}
          manualLabel="Edit foods by hand instead"
        />
      )}

      {/* Step 3: Review */}
      {(view === "review" || view === "confirming") && parsedSchedule && (() => {
        const cur = currentSchedule

        // Upcoming visit (Slice 2a): value plus where it came from
        const upcomingText = visitLoadFailed ? "Unchanged" : upcoming?.value ? formatVisit(upcoming.value) : "Not set"
        const upcomingSource =
          visitLoadFailed ? "Couldn't load the current visit. It stays as it is; change it in Settings." :
          upcoming?.source === "notes" ? "From the notes" :
          upcoming?.source === "suggested" ? "Suggested: last visit plus one. Change it in Settings." :
          "Enter it in Settings, next to the appointment date."

        // Treatment foods
        const removedTreatment = (cur?.treatmentFoods ?? []).filter(
          f => !parsedSchedule.treatmentFoods.some(nf => foodNamesMatch(nf.name, f.name))
        )

        // Maintenance (daily + weekly combined)
        const allNewMaint = [...parsedSchedule.maintenanceFoods, ...parsedSchedule.weeklyFoods]
        const allCurMaint = [...(cur?.maintenanceFoods ?? []), ...(cur?.weeklyFoods ?? [])]
        const removedMaint = allCurMaint.filter(
          f => !allNewMaint.some(nf => foodNamesMatch(nf.name, f.name))
        )

        return (
          <div className="px-4 pt-6 pb-24 flex flex-col gap-5">
            {/* Upcoming visit card */}
            <div className="bg-white rounded-xl p-4" style={{ border: "0.5px solid var(--color-primary-border)" }}>
              <p className="text-xs font-semibold uppercase tracking-wide mb-3" style={{ color: "var(--color-text-secondary)" }}>
                Upcoming visit
              </p>
              <p className="text-sm font-semibold" style={{ color: "var(--color-text-primary)" }}>{upcomingText}</p>
              <p className="text-xs mt-1" style={{ color: "var(--color-text-secondary)" }}>{upcomingSource}</p>
              <p className="text-xs mt-2" style={{ color: "var(--color-text-muted)" }}>Resets to Week 1, Day 1</p>
            </div>

            {/* Groups removed by this plan (Slice 2a) */}
            {groupPrune && groupPrune.removed.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
                  Groups
                </p>
                <div className="bg-white rounded-xl p-4 flex flex-col gap-2" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                  {groupPrune.removed.map(r => (
                    <p key={r.group.id} className="text-sm" style={{ color: "var(--color-text-primary)" }}>
                      {groupRemovalMessage(r)}
                    </p>
                  ))}
                </div>
              </div>
            )}

            {/* Treatment foods */}
            {(parsedSchedule.treatmentFoods.length > 0 || removedTreatment.length > 0) && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
                  Treatment foods
                </p>
                <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                  {parsedSchedule.treatmentFoods.map((food, i) => {
                    const inCurrent = cur?.treatmentFoods.some(f => foodNamesMatch(f.name, food.name))
                    const kind = inCurrent ? "updated" : "new"
                    return (
                      <div
                        key={food.name}
                        className="flex items-center justify-between px-4 py-3"
                        style={{ borderBottom: i < parsedSchedule.treatmentFoods.length - 1 || removedTreatment.length > 0 ? "0.5px solid var(--color-primary-border)" : undefined }}
                      >
                        <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                        <DiffBadge kind={kind} />
                      </div>
                    )
                  })}
                  {removedTreatment.map((food, i) => (
                    <div
                      key={food.name}
                      className="flex items-center justify-between px-4 py-3"
                      style={{ borderBottom: i < removedTreatment.length - 1 ? "0.5px solid var(--color-primary-border)" : undefined }}
                    >
                      <span className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{food.name}</span>
                      <DiffBadge kind="removed" detail="Not in new plan" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Maintenance foods */}
            {(allNewMaint.length > 0 || removedMaint.length > 0) && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
                  Maintenance foods
                </p>
                <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                  {allNewMaint.map((food, i) => {
                    const inCurrent = allCurMaint.some(f => foodNamesMatch(f.name, food.name))
                    const kind = inCurrent ? "kept" : "new"
                    return (
                      <div
                        key={food.name + i}
                        className="flex items-center justify-between px-4 py-3"
                        style={{ borderBottom: i < allNewMaint.length - 1 || removedMaint.length > 0 ? "0.5px solid var(--color-primary-border)" : undefined }}
                      >
                        <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                        <DiffBadge kind={kind} />
                      </div>
                    )
                  })}
                  {removedMaint.map((food, i) => (
                    <div
                      key={food.name + "-removed"}
                      className="flex items-center justify-between px-4 py-3"
                      style={{ borderBottom: i < removedMaint.length - 1 ? "0.5px solid var(--color-primary-border)" : undefined }}
                    >
                      <span className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{food.name}</span>
                      <DiffBadge kind="removed" detail="Not in new plan" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Medications (fix round bug 9): kept unless the user opts in to a change */}
            {medRows.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
                  Medications
                </p>
                <p className="text-xs mb-2" style={{ color: "var(--color-text-secondary)" }}>
                  Your medications stay as they are unless you choose a change below.
                </p>
                <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                  {medRows.map((row, i) => {
                    const on = medChoices[row.key] ?? row.defaultApply
                    const shown = row.current ?? row.parsed!
                    const choice =
                      row.status === "changed" ? { label: `Use new: ${medLine(row.parsed!)}`, note: `Now: ${medLine(row.current!)}` }
                      : row.status === "missing" ? { label: "Remove", note: "Not in the new plan" }
                      : row.status === "new" ? { label: "Add", note: `New in this plan: ${medLine(row.parsed!)}` }
                      : null
                    return (
                      <div
                        key={row.key}
                        className="flex flex-col gap-1 px-4 py-3"
                        style={{ borderBottom: i < medRows.length - 1 ? "0.5px solid var(--color-primary-border)" : undefined }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{shown.name}</span>
                          {/* The badge shows what Confirm will save */}
                          {row.status === "new"
                            ? (on ? <DiffBadge kind="new" /> : <span className="text-xs shrink-0" style={{ color: "var(--color-text-secondary)" }}>Not added</span>)
                            : <DiffBadge kind={!on ? "kept" : row.status === "changed" ? "updated" : "removed"} />}
                        </div>
                        <span className="text-xs" style={{ color: "var(--color-text-secondary)" }}>
                          {choice ? choice.note : medLine(shown)}
                        </span>
                        {choice && (
                          <label className="flex items-center gap-2 text-sm" style={{ color: "var(--color-text-primary)" }}>
                            <input
                              type="checkbox"
                              checked={on}
                              disabled={view === "confirming"}
                              onChange={e => setMedChoices(prev => ({ ...prev, [row.key]: e.target.checked }))}
                            />
                            {choice.label}
                          </label>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Appointment date */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
                Next appointment
              </p>
              <div className="bg-white rounded-xl px-4 py-3 flex items-center justify-between" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Appointment date</span>
                <input
                  type="date"
                  value={appointmentDate}
                  onChange={e => setAppointmentDate(e.target.value)}
                  className="text-sm bg-transparent outline-none border-none text-right"
                  style={{ color: "var(--color-text-secondary)" }}
                />
              </div>
            </div>

            {/* Confirm CTA */}
            <button
              className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
              style={{ background: "var(--color-primary-mid)" }}
              onClick={handleConfirm}
              disabled={view === "confirming"}
            >
              {view === "confirming" ? "Saving…" : "Confirm new cycle"}
            </button>
          </div>
        )
      })()}

      {/* Step 3.5: Per-food starting position */}
      {view === "position" && (
        <div className="px-4 pt-6 pb-24 flex flex-col gap-4">
          <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
            Set each treatment food&apos;s starting week and day for this cycle. Defaults to Week 1, Day 1.
          </p>
          <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
            <FoodPositionStepper entries={positionEntries} onChange={handlePositionChange} disabled={positionSaving} />
          </div>
          {positionError && (
            <p className="text-sm" style={{ color: "#dc2626" }}>{positionError}</p>
          )}
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-50"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={handleConfirmPositions}
            disabled={positionSaving}
          >
            {positionSaving ? "Saving…" : "Confirm starting positions"}
          </button>
        </div>
      )}

      {/* Step 4: Success */}
      {view === "success" && parsedSchedule && (() => {
        const startingPositionLabel = positionEntries.length > 0
          ? positionEntries.every(e => e.week === positionEntries[0].week && e.day === positionEntries[0].day)
            ? `Week ${positionEntries[0].week}, Day ${positionEntries[0].day}`
            : "Varies by food (see Settings)"
          : "Week 1, Day 1"

        return (
        <div className="px-4 pt-8 pb-24 flex flex-col items-center gap-6">
          {/* Animated ring with avatar */}
          <div className="relative flex items-center justify-center" style={{ width: 120, height: 120 }}>
            <svg width="120" height="120" viewBox="0 0 120 120">
              {/* Track */}
              <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="var(--color-primary-border)" strokeWidth="8" />
              {/* Ghost arc: old visit */}
              {oldIdx > 0 && (
                <circle
                  cx="60" cy="60" r={RADIUS}
                  fill="none"
                  stroke="#ff9966"
                  strokeWidth="8"
                  strokeOpacity="0.55"
                  strokeDasharray={`${CIRCUM} ${CIRCUM}`}
                  strokeDashoffset={ghostOffset}
                  strokeLinecap="round"
                  style={{ transform: "rotate(-90deg)", transformOrigin: "60px 60px" }}
                />
              )}
              {/* Animated sky blue arc: new visit */}
              <circle
                cx="60" cy="60" r={RADIUS}
                fill="none"
                stroke="var(--color-ring-new)"
                strokeWidth="8"
                strokeDasharray={`${CIRCUM} ${CIRCUM}`}
                strokeDashoffset={blueOffset}
                strokeLinecap="round"
                style={{
                  transform: "rotate(-90deg)",
                  transformOrigin: "60px 60px",
                  transition: "stroke-dashoffset 1.4s ease",
                }}
              />
            </svg>
            {/* Avatar overlay */}
            <div
              className="absolute rounded-full overflow-hidden flex items-center justify-center"
              style={{ width: 80, height: 80, background: "var(--color-primary-light)", fontSize: 34 }}
            >
              {childPhotoUrl ? (
                <img src={childPhotoUrl} alt="Child" className="w-full h-full object-cover" />
              ) : (
                "🧒"
              )}
            </div>
          </div>

          {/* Title */}
          <div className="text-center">
            <h2 className="text-xl font-bold" style={{ color: "var(--color-text-primary)" }}>
              {upcoming?.value
                ? `${formatVisit(upcoming.value)} is next`
                : "New cycle is live"}
            </h2>
          </div>

          {/* Legend */}
          <div className="flex items-center gap-6">
            {oldIdx > 0 && (
              <div className="flex items-center gap-1.5">
                <div style={{ width: 10, height: 10, borderRadius: "50%", background: "#ff9966", opacity: 0.85 }} />
                <span className="text-xs" style={{ color: "var(--color-text-secondary)" }}>{formatVisitLabel(previousVisit)}</span>
              </div>
            )}
            <div className="flex items-center gap-1.5">
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: "var(--color-ring-new)" }} />
              <span className="text-xs" style={{ color: "var(--color-text-secondary)" }}>{formatVisitLabel(upcoming?.value)}</span>
            </div>
          </div>

          {/* Summary card */}
          <div className="w-full bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
            {[
              { label: "Upcoming visit", value: formatVisitLabel(upcoming?.value) },
              { label: "Starting position", value: startingPositionLabel },
              {
                label: "Next appointment",
                value: appointmentDate
                  ? new Date(appointmentDate + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                  : "—",
              },
              { label: "Buffer days", value: bufferText },
            ].map((row, i, arr) => (
              <div
                key={row.label}
                className="flex items-center justify-between px-4 py-3"
                style={{ borderBottom: i < arr.length - 1 ? "0.5px solid var(--color-primary-border)" : undefined }}
              >
                <span className="text-sm" style={{ color: "var(--color-text-secondary)" }}>{row.label}</span>
                <span className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>{row.value}</span>
              </div>
            ))}
          </div>

          {/* Start dosing CTA */}
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={() => router.push("/daily")}
          >
            Start dosing
          </button>
        </div>
        )
      })()}

      {/* Error */}
      {view === "error" && (
        <div className="px-4 pt-6 pb-24 flex flex-col gap-4">
          <p className="text-sm font-medium" style={{ color: "#dc2626" }}>Error: {error}</p>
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
