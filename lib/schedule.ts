import { ParsedSchedule, TreatmentFood, TreatmentWeek, FoodProgress, RecommendedFood, RampStep, RampTreatmentFood, RampMaintenanceFood, ReactionRamp, RampDoseOverride, DoseLogDay, PreviousRamp, WeeklyFood } from "./types"
import { weeklyTarget } from "./cadence"

export const MS_PER_DAY = 1000 * 60 * 60 * 24

export function parseDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  return new Date(y, m - 1, d)
}

export function formatDateOnly(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function todayDateString(): string {
  return formatDateOnly(new Date())
}

export function addDays(dateStr: string, n: number): string {
  const d = parseDateOnly(dateStr)
  d.setDate(d.getDate() + n)
  return formatDateOnly(d)
}

export function positionIndexOf(week: number, day: number): number {
  return (week - 1) * 7 + (day - 1)
}

export function positionFromIndex(index: number): { week: number; day: number } {
  return { week: Math.floor(index / 7) + 1, day: (index % 7) + 1 }
}

/** Today's calendar-derived position. Never persisted by this function — callers decide whether to write it. */
export function getCalendarPosition(
  cycleStartDate: string,
  skipCount: number
): { week: number; day: number } {
  const start = parseDateOnly(cycleStartDate)
  const today = parseDateOnly(todayDateString())
  const dayIndex = Math.round((today.getTime() - start.getTime()) / MS_PER_DAY)
  const positionIndex = Math.max(0, dayIndex - skipCount)
  return positionFromIndex(positionIndex)
}

/** Inverse of getCalendarPosition — used by onboarding/Settings to re-anchor cycle_start_date from a chosen week/day, as of today. */
export function cycleStartDateForPosition(week: number, day: number): string {
  return addDays(todayDateString(), -positionIndexOf(week, day))
}

/** Forward projection — used by buffer calc to find the calendar date a future position (e.g. final week's Day 7) will fall on, assuming no further skips beyond skipCount. */
export function projectedDateForPosition(
  cycleStartDate: string,
  skipCount: number,
  week: number,
  day: number
): string {
  return addDays(cycleStartDate, positionIndexOf(week, day) + skipCount)
}

export type BufferResult =
  | { kind: "hidden" }
  | { kind: "past" }
  | { kind: "days"; count: number }
  | { kind: "behind"; count: number }

export function getTotalTreatmentWeeks(schedule: ParsedSchedule): number {
  if (schedule.treatmentFoods.length === 0) return 0
  return Math.max(...schedule.treatmentFoods.flatMap(f => f.weeks.map(w => w.week)))
}

export interface TreatmentFoodForWeek {
  food: TreatmentFood
  weekEntry: TreatmentWeek
  isContinuing: boolean
}

export function getTreatmentFoodsForWeek(
  schedule: ParsedSchedule,
  week: number
): TreatmentFoodForWeek[] {
  return schedule.treatmentFoods.map((food) => {
    const exactEntry = food.weeks.find((w) => w.week === week)
    if (exactEntry) {
      return { food, weekEntry: exactEntry, isContinuing: false }
    }
    // Week exceeds defined schedule — use last week's entry, mark as continuing
    const sortedWeeks = [...food.weeks].sort((a, b) => a.week - b.week)
    const lastEntry = sortedWeeks[sortedWeeks.length - 1]
    return { food, weekEntry: lastEntry, isContinuing: true }
  })
}

export function getTreatmentFoodEntry(
  food: TreatmentFood,
  week: number
): { weekEntry: TreatmentWeek; isContinuing: boolean } {
  const exactEntry = food.weeks.find(w => w.week === week)
  if (exactEntry) return { weekEntry: exactEntry, isContinuing: false }
  const sortedWeeks = [...food.weeks].sort((a, b) => a.week - b.week)
  const lastEntry = sortedWeeks[sortedWeeks.length - 1]
  return { weekEntry: lastEntry, isContinuing: true }
}

export function getGlobalPosition(
  progress: Map<string, FoodProgress>
): { week: number; day: number } {
  if (progress.size === 0) return { week: 1, day: 1 }
  let minIndex = Infinity
  let result = { week: 1, day: 1 }
  for (const fp of progress.values()) {
    const idx = (fp.week - 1) * 7 + (fp.day - 1)
    if (idx < minIndex) {
      minIndex = idx
      result = { week: fp.week, day: fp.day }
    }
  }
  return result
}

export function getFurthestAheadPosition(
  progress: Map<string, FoodProgress>
): { week: number; day: number } {
  if (progress.size === 0) return { week: 1, day: 1 }
  let maxIndex = -Infinity
  let result = { week: 1, day: 1 }
  for (const fp of progress.values()) {
    const idx = (fp.week - 1) * 7 + (fp.day - 1)
    if (idx > maxIndex) {
      maxIndex = idx
      result = { week: fp.week, day: fp.day }
    }
  }
  return result
}

export function advanceFoodProgress(fp: FoodProgress, completedAt: string): FoodProgress {
  const newCompletedDays = fp.completedDays + 1
  return newCompletedDays >= 7
    ? { ...fp, week: fp.week + 1, day: 1, completedDays: 0, lastCompletedAt: completedAt }
    : { ...fp, day: newCompletedDays + 1, completedDays: newCompletedDays, lastCompletedAt: completedAt }
}

// A gap-filled row (ensure_dose_log_day) is stamped with noon UTC of its own
// dose_date, and a later trailing edit (updateDoseLogCheckedFoods) never
// touches completed_at — so this exact instant surviving unchanged is how
// we tell "this timestamp is a synthetic placeholder, ignore it for
// same-day precision" from "this timestamp reflects a real tap," which a
// same-day anchor comparison needs to distinguish (see c9993fa).
export function isSyntheticGapTimestamp(entry: { doseDate: string; completedAt: string }): boolean {
  return new Date(entry.completedAt).getTime() === new Date(`${entry.doseDate}T12:00:00Z`).getTime()
}

export function recomputeFoodProgressFromHistory(
  schedule: ParsedSchedule,
  doseLogDays: DoseLogDay[],
  currentProgress: Map<string, FoodProgress>,
  excludeFoodNames: Set<string>
): Map<string, FoodProgress> {
  const sorted = [...doseLogDays].sort((a, b) =>
    a.completedAt < b.completedAt ? -1 : a.completedAt > b.completedAt ? 1 : 0
  )
  const result = new Map<string, FoodProgress>()
  for (const food of schedule.treatmentFoods) {
    if (excludeFoodNames.has(food.name)) {
      const existing = currentProgress.get(food.name)
      if (existing) result.set(food.name, existing)
      continue
    }
    const existing = currentProgress.get(food.name)
    const anchorWeek = existing?.anchorWeek ?? 1
    const anchorDay = existing?.anchorDay ?? 1
    const anchorAt = existing?.anchorAt ?? (sorted.length > 0 ? sorted[0].completedAt : new Date().toISOString())
    const anchorDate = formatDateOnly(new Date(anchorAt))
    let fp: FoodProgress = {
      foodName: food.name, week: anchorWeek, day: anchorDay,
      completedDays: anchorDay - 1, lastCompletedAt: null,
      anchorWeek, anchorDay, anchorAt,
    }
    for (const entry of sorted) {
      if (entry.doseDate < anchorDate) continue
      if (entry.doseDate === anchorDate && !isSyntheticGapTimestamp(entry) && entry.completedAt < anchorAt) continue
      if (entry.checkedFoods[`evening-${food.name}`]) {
        fp = advanceFoodProgress(fp, entry.completedAt)
      }
    }
    result.set(food.name, fp)
  }
  return result
}

export function parseFrequencyLow(freq: string): number {
  const match = freq.match(/\d+/)
  return match ? parseInt(match[0], 10) : 0
}

export function foodsAreInSync(progress: Map<string, FoodProgress>): boolean {
  if (progress.size <= 1) return true
  const values = [...progress.values()]
  const first = values[0]
  return values.every(fp => fp.week === first.week && fp.day === first.day)
}

export function calculateBufferFromProgress(
  appointmentDateStr: string | null,
  totalTreatmentWeeks: number,
  slowestWeek: number,
  slowestCompletedDays: number,
  fliesToAppointments: boolean
): BufferResult {
  if (!appointmentDateStr || totalTreatmentWeeks === 0) return { kind: "hidden" }

  const apptDate = parseDateOnly(appointmentDateStr)
  const todayMidnight = parseDateOnly(todayDateString())
  if (apptDate <= todayMidnight) return { kind: "past" }

  // remainingDays = calendar days from today until the slowest food reaches its final Day 7
  // Formula derived from: positionIndex(totalWeeks, 7) - positionIndex(slowestWeek, slowestDay)
  // where slowestDay = slowestCompletedDays + 1
  const remainingDays =
    (totalTreatmentWeeks - slowestWeek) * 7 + (6 - slowestCompletedDays)
  const finalDay7Date = parseDateOnly(addDays(todayDateString(), remainingDays))
  const bufferDays =
    Math.round((apptDate.getTime() - finalDay7Date.getTime()) / MS_PER_DAY) - 1 - (fliesToAppointments ? 1 : 0)

  if (bufferDays < 0) return { kind: "behind", count: Math.abs(bufferDays) }
  return { kind: "days", count: bufferDays }
}

export function getVisitIndex(visitNumber: string | null): number {
  if (!visitNumber) return 0
  const v = visitNumber.toLowerCase().trim()
  if (v === "launch") return 0
  if (v.startsWith("tolerance")) return v.includes("2") ? 22 : 21
  if (v.includes("annual")) return 24
  if (v.startsWith("remission")) return 23
  const numeric = v.startsWith("visit ") ? v.slice(6).trim() : v
  const n = parseInt(numeric, 10)
  return isNaN(n) ? 0 : Math.min(n, 20)
}

// Maps a medication frequency string to which sessions it should appear in.
// Defaults to morning for once-daily medications.
// Task 71: two or more a day in any common wording ("2 per day", "2 x daily",
// "two times a day", "2/day", "every 12 hours", "morning and evening") is both
// sessions. Before, only "twice", "bid", "2x" and "2 times" were, so the rest
// showed once a day, in the morning (or only the evening, for "morning and evening").
const TWICE_WORDS = /\b(twice|bid|b\.i\.d|q12h|q 12 h|every 12 hours?)\b/
const N_PER_DAY = /\b([2-9]|two|three|four)\s*(x|×|times?)?\s*(\/\s*day|per day|a day|each day|daily|times?|x|×)(?![a-z])/
const MORNING_WORD = /\b(morning|am|breakfast)\b/
const EVENING_WORD = /\b(evening|pm|night|bedtime|dinner)\b/
export function getMedicationSessions(frequency: string): ("morning" | "evening")[] {
  const f = (frequency ?? "").toLowerCase()
  if (TWICE_WORDS.test(f) || N_PER_DAY.test(f) || (MORNING_WORD.test(f) && EVENING_WORD.test(f))) {
    return ["morning", "evening"]
  }
  if (f.includes("evening") || f.includes("pm") || f.includes("night") || f.includes("bedtime")) {
    return ["evening"]
  }
  return ["morning"]
}

// Longest-first so "morning-weekly-"/"morning-med-" aren't shadowed by the shorter "morning-" prefix.
const FOOD_KEY_PREFIXES = ["morning-weekly-", "morning-med-", "evening-med-", "morning-", "evening-"]

function stripFoodKeyPrefix(key: string): string | null {
  for (const prefix of FOOD_KEY_PREFIXES) {
    if (key.startsWith(prefix)) {
      if (prefix.includes("-med-")) return null
      return key.slice(prefix.length)
    }
  }
  return null
}

// Credits/debits a checked-food's weekly Recommended Foods count when its name
// matches a recommendedFoods entry. Returns null when there's nothing to change
// (no match, or val === wasChecked — the transition guard that prevents a bulk
// group-check from double-crediting members already at the target state).
export function applyCrossCategoryCredit(
  recommendedFoods: RecommendedFood[],
  counts: Record<string, Record<string, number>>,
  weekKey: string,
  key: string,
  val: boolean,
  wasChecked: boolean
): Record<string, Record<string, number>> | null {
  if (val === wasChecked) return null

  const foodName = stripFoodKeyPrefix(key)
  if (foodName === null) return null

  const matchedFood = recommendedFoods.find(f => f.name.toLowerCase() === foodName.toLowerCase())
  if (!matchedFood) return null

  const weekCounts = counts[weekKey] ?? {}
  const current = weekCounts[matchedFood.name] ?? 0
  const updated = val ? current + 1 : Math.max(0, current - 1)

  return {
    ...counts,
    [weekKey]: { ...weekCounts, [matchedFood.name]: updated },
  }
}

export function treatmentRampDone(ramp: ReactionRamp): boolean {
  return ramp.treatmentFoods.length === 0 || ramp.treatmentFoods.every(f => f.complete)
}

export function treatmentRampActive(ramp: ReactionRamp | null): boolean {
  if (!ramp) return false
  return ramp.active && !treatmentRampDone(ramp)
}

interface RampStepState {
  steps: RampStep[]
  currentStep: number
  daysInStep: number
  complete: boolean
}

export function advanceRampStepState(
  state: RampStepState
): { currentStep: number; daysInStep: number; complete: boolean } {
  if (state.complete) {
    return { currentStep: state.currentStep, daysInStep: state.daysInStep, complete: true }
  }
  const step = state.steps[state.currentStep]
  if (!step) {
    return { currentStep: state.currentStep, daysInStep: state.daysInStep, complete: true }
  }
  const daysInStep = state.daysInStep + 1
  if (daysInStep >= step.days) {
    const nextStep = state.currentStep + 1
    if (nextStep >= state.steps.length) {
      return { currentStep: state.currentStep, daysInStep, complete: true }
    }
    return { currentStep: nextStep, daysInStep: 0, complete: false }
  }
  return { currentStep: state.currentStep, daysInStep, complete: false }
}

export function getRampOverrides(
  ramp: ReactionRamp | null
): { treatment: Map<string, RampDoseOverride>; maintenance: Map<string, RampDoseOverride> } {
  const treatment = new Map<string, RampDoseOverride>()
  const maintenance = new Map<string, RampDoseOverride>()
  if (!ramp) return { treatment, maintenance }

  if (treatmentRampActive(ramp)) {
    for (const food of ramp.treatmentFoods) {
      if (food.complete) {
        treatment.set(food.name, { dose: food.returnDose, unit: food.returnUnit, capped: food.wasCapped })
        continue
      }
      const step = food.steps[food.currentStep]
      if (step) {
        treatment.set(food.name, { dose: step.dose, unit: step.unit, capped: food.wasCapped })
      }
    }
  }

  if (ramp.active) {
    for (const food of ramp.maintenanceFoods) {
      if (food.complete) continue
      const step = food.steps[food.currentStep]
      if (step) {
        maintenance.set(food.name, { dose: step.dose, unit: step.unit })
      }
    }
  }

  return { treatment, maintenance }
}

export interface DayAdvanceResult {
  updatedProgress: Map<string, FoodProgress>
  updatedRampTreatmentFoods: RampTreatmentFood[]
  updatedRampMaintenanceFoods: RampMaintenanceFood[]
}

// Decides, per checked food, whether its PERMANENT position (treatment_food_progress)
// advances or its RAMP STEP advances instead — a food actively ramping (present in
// ramp.treatmentFoods and the ramp's treatment side not yet fully done) is frozen here;
// its ramp entry advances instead via advanceRampStepState. Every other checked
// treatment food advances treatment_food_progress exactly as it always has. Maintenance
// ramp foods advance independently, gated only on that specific food being checked
// (morning-<name>) and not yet complete. Shared by handleCompleteDay (today's live
// checkboxes) and the lazy auto-rollover reconciliation (a missed prior day's saved
// checkbox snapshot) — both must resolve a day's checked foods identically.
export function advanceProgressForDay(
  schedule: ParsedSchedule,
  checkedFoods: Record<string, boolean>,
  foodProgress: Map<string, FoodProgress>,
  ramp: ReactionRamp | null,
  completedAt: string
): DayAdvanceResult {
  const wasTreatmentRampActive = treatmentRampActive(ramp)
  const updatedProgress = new Map(foodProgress)
  const updatedRampTreatmentFoods = ramp ? ramp.treatmentFoods.map(f => ({ ...f })) : []

  for (const food of schedule.treatmentFoods) {
    const key = `evening-${food.name}`
    if (!checkedFoods[key]) continue

    const rampIndex = updatedRampTreatmentFoods.findIndex(f => f.name === food.name)
    if (wasTreatmentRampActive && rampIndex !== -1) {
      const rampFood = updatedRampTreatmentFoods[rampIndex]
      updatedRampTreatmentFoods[rampIndex] = { ...rampFood, ...advanceRampStepState(rampFood) }
      continue
    }

    const fp = updatedProgress.get(food.name)
    if (!fp) continue
    const newCompletedDays = fp.completedDays + 1
    if (newCompletedDays >= 7) {
      updatedProgress.set(food.name, { ...fp, week: fp.week + 1, day: 1, completedDays: 0, lastCompletedAt: completedAt })
    } else {
      updatedProgress.set(food.name, { ...fp, day: newCompletedDays + 1, completedDays: newCompletedDays, lastCompletedAt: completedAt })
    }
  }

  const updatedRampMaintenanceFoods = ramp
    ? ramp.maintenanceFoods.map(f => {
        if (f.complete) return { ...f }
        if (!checkedFoods[`morning-${f.name}`]) return { ...f }
        return { ...f, ...advanceRampStepState(f) }
      })
    : []

  return { updatedProgress, updatedRampTreatmentFoods, updatedRampMaintenanceFoods }
}

export interface RampAdvanceResult {
  nextRamp: ReactionRamp
  justFinishedTreatment: boolean
  fullyDone: boolean
}

// Given a ramp and its post-advancement treatment/maintenance food arrays (from
// advanceProgressForDay), decides: did the treatment side just transition from
// not-done to done this call (justFinishedTreatment — gates the one-time
// appendPreviousRamp history write), and is the WHOLE ramp now done, treatment
// and maintenance both (fullyDone — gates clearing reaction_ramp back to
// inactive). Callers still own the actual I/O (appendPreviousRamp/saveReactionRamp)
// and the rampDay increment decision — this only computes what the resulting
// ramp object and its two lifecycle flags should be.
export function resolveRampAfterAdvance(
  ramp: ReactionRamp,
  updatedRampTreatmentFoods: RampTreatmentFood[],
  updatedRampMaintenanceFoods: RampMaintenanceFood[],
  wasTreatmentRampActive: boolean
): RampAdvanceResult {
  const nextRamp: ReactionRamp = {
    ...ramp,
    rampDay: ramp.active ? ramp.rampDay + 1 : ramp.rampDay,
    treatmentFoods: updatedRampTreatmentFoods,
    maintenanceFoods: updatedRampMaintenanceFoods,
  }
  const justFinishedTreatment = wasTreatmentRampActive && treatmentRampDone(nextRamp)
  const fullyDone = treatmentRampDone(nextRamp) && nextRamp.maintenanceFoods.every(f => f.complete)
  return { nextRamp, justFinishedTreatment, fullyDone }
}

/**
 * Decision 11 (L3): a day counts toward the reaction-ramp day counter when
 * anything other than a weekly-section food was checked. Weekly gives alone
 * never move the ramp.
 */
export function countsTowardRampDay(checkedFoods: Record<string, boolean>): boolean {
  return Object.entries(checkedFoods).some(([key, val]) => val && !key.startsWith("morning-weekly-"))
}

export interface FinalizeDayRampResult {
  updatedRamp: ReactionRamp | null
  justFinishedTreatment: boolean
  finishedEntry: PreviousRamp | null
}

// Advances a ramp's step/daysInStep state by exactly one calendar day, given that
// day's checked foods — the same per-day advancement handleCompleteDay performs live,
// extracted so nightly finalization can replay missed days one at a time. Unlike
// treatment position (safely re-derivable via recomputeFoodProgressFromHistory), ramp
// state is incremental and must be advanced in order, day by day. Calls
// advanceProgressForDay with an empty foodProgress Map deliberately: this function only
// needs the ramp-side output (updatedRampTreatmentFoods/updatedRampMaintenanceFoods),
// and advanceProgressForDay's foodProgress handling is independent of and unaffected by
// the ramp branch — see the guard at its `if (!fp) continue` line.
export function finalizeDayRamp(
  schedule: ParsedSchedule,
  checkedFoods: Record<string, boolean>,
  ramp: ReactionRamp | null,
  completedAt: string
): FinalizeDayRampResult {
  if (!ramp) return { updatedRamp: null, justFinishedTreatment: false, finishedEntry: null }

  const wasTreatmentRampActive = treatmentRampActive(ramp)
  const { updatedRampTreatmentFoods, updatedRampMaintenanceFoods } =
    advanceProgressForDay(schedule, checkedFoods, new Map(), ramp, completedAt)

  const { nextRamp, justFinishedTreatment, fullyDone } = resolveRampAfterAdvance(
    ramp, updatedRampTreatmentFoods, updatedRampMaintenanceFoods, wasTreatmentRampActive
  )

  const finishedEntry: PreviousRamp | null = justFinishedTreatment
    ? {
        startedAt: ramp.startedAt,
        endedAt: completedAt,
        rampDayCount: nextRamp.rampDay,
        treatmentFoods: nextRamp.treatmentFoods,
        maintenanceFoods: nextRamp.maintenanceFoods,
      }
    : null

  const updatedRamp = fullyDone
    ? { active: false, startedAt: "", rampDay: 0, startedAtWeek: 0, startedAtDay: 0, treatmentFoods: [], maintenanceFoods: [] }
    : nextRamp

  return { updatedRamp, justFinishedTreatment, finishedEntry }
}

export type DayStatus = "complete" | "treatment-complete" | "treatment-partial" | "treatment-missed" | "none-scheduled"

export function classifyDoseLogDay(entry: DoseLogDay, fallbackSchedule: ParsedSchedule): DayStatus {
  const s = entry.scheduleSnapshot ?? fallbackSchedule

  const treatmentKeys = getTreatmentFoodsForWeek(s, entry.week).map(({ food }) => `evening-${food.name}`)
  if (treatmentKeys.length === 0) return "none-scheduled"

  const treatmentCheckedCount = treatmentKeys.filter(k => entry.checkedFoods[k]).length
  if (treatmentCheckedCount === 0) return "treatment-missed"
  if (treatmentCheckedCount < treatmentKeys.length) return "treatment-partial"

  // Weekly foods are tracked per treatment week (getWeeklyFoodStatus), never
  // per day — they don't affect a day's status.
  const maintenanceKeys = s.maintenanceFoods.map(f => `morning-${f.name}`)
  const medicationKeys = (s.medications ?? []).flatMap(med =>
    getMedicationSessions(med.frequency).map(session => `${session}-med-${med.name}`)
  )
  const allMaintenanceChecked = maintenanceKeys.every(k => entry.checkedFoods[k])
  const allMedsChecked = medicationKeys.every(k => entry.checkedFoods[k])

  return allMaintenanceChecked && allMedsChecked ? "complete" : "treatment-complete"
}

function hasWeeklyGive(row: DoseLogDay): boolean {
  return Object.entries(row.checkedFoods).some(([key, val]) => val && key.startsWith("morning-weekly-"))
}

/**
 * The dose_log rows forming targetDate's treatment week: the maximal run of
 * consecutive rows (sorted by dose_date; calendar gaps ignored) around
 * targetDate whose `week` equals targetWeek. A new treatment week number is
 * the Day-1 reset. A frozen position just stretches the run.
 *
 * Rows are kept on the same side of cycleStartDate as targetDate.
 *
 * A synthetic gap-fill row (isSyntheticGapTimestamp) with no weekly gives is
 * skipped over, not treated as a boundary: the walk continues past it, so its
 * calendar-derived `week` (which can disagree with the real treatment week
 * after a skipped day) can never end or split the run. It is left out of the
 * result because it has no gives to contribute. The target row itself is
 * always kept.
 */
export function getWeekWindow(
  rows: DoseLogDay[],
  targetDate: string,
  targetWeek: number,
  cycleStartDate: string
): DoseLogDay[] {
  const targetInCycle = targetDate >= cycleStartDate
  const sorted = rows
    .filter(r => (r.doseDate >= cycleStartDate) === targetInCycle)
    .filter(r => r.doseDate === targetDate || !(isSyntheticGapTimestamp(r) && !hasWeeklyGive(r)))
    .sort((a, b) => (a.doseDate < b.doseDate ? -1 : a.doseDate > b.doseDate ? 1 : 0))

  let at = sorted.findIndex(r => r.doseDate >= targetDate)
  if (at === -1) at = sorted.length
  let lo = at
  let hi = sorted[at]?.doseDate === targetDate ? at + 1 : at
  while (lo > 0 && sorted[lo - 1].week === targetWeek) lo--
  while (hi < sorted.length && sorted[hi].week === targetWeek) hi++
  return sorted.slice(lo, hi)
}

export interface WeeklyFoodCadence {
  /** Days in the week window with a give. */
  count: number
  /** Min gives per week, or null for a food with no target (ad hoc). */
  target: number | null
  met: boolean
  /** Days still available minus gives still needed. Null without a target or target day. */
  slack: number | null
}

export interface WeeklyFoodStatus {
  /** Weekly food name → ascending dose_dates in the window with a give. */
  givenDates: Map<string, string[]>
  perFood: Map<string, WeeklyFoodCadence>
  /** Foods that have met their target. */
  givenCount: number
  /** Foods that have a target. */
  total: number
  /** Every food with a target has met it. False when no food has one. */
  allGiven: boolean
}

// Decision 8: a give is any food key for this name, whatever its prefix.
// Medication keys never count (stripFoodKeyPrefix drops them). A day counts once.
function foodGiveDates(windowRows: DoseLogDay[], name: string): string[] {
  const want = name.trim().toLowerCase()
  const dates = new Set<string>()
  for (const row of windowRows) {
    const given = Object.entries(row.checkedFoods).some(
      ([key, val]) => val && stripFoodKeyPrefix(key)?.trim().toLowerCase() === want
    )
    if (given) dates.add(row.doseDate)
  }
  return [...dates].sort()
}

function cadenceFromDates(dates: string[], food: WeeklyFood, targetDate: string | null, targetDay: number | null): WeeklyFoodCadence {
  const count = dates.length
  const target = weeklyTarget(food)
  const met = target !== null && count >= target
  let slack: number | null = null
  if (target !== null && targetDay !== null) {
    const needed = Math.max(0, target - count)
    const givenOnTarget = targetDate !== null && dates.includes(targetDate)
    const available = 7 - targetDay + (givenOnTarget ? 0 : 1)
    slack = available - needed
  }
  return { count, target, met, slack }
}

/** Spec rules 3 and 6 for one food over the week window. */
export function getWeeklyFoodCadence(
  windowRows: DoseLogDay[],
  food: WeeklyFood,
  targetDate: string | null,
  targetDay: number | null
): WeeklyFoodCadence {
  return cadenceFromDates(foodGiveDates(windowRows, food.name), food, targetDate, targetDay)
}

/** "Behind: 2 more needed, 1 day left" when slack is below 0, else null. */
export function weeklyBehindLabel(c: WeeklyFoodCadence): string | null {
  if (c.target === null || c.slack === null || c.slack >= 0) return null
  const needed = Math.max(0, c.target - c.count)
  const daysLeft = c.slack + needed
  return `Behind: ${needed} more needed, ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`
}

export function getWeeklyFoodStatus(
  windowRows: DoseLogDay[],
  weeklyFoods: WeeklyFood[],
  targetDate: string | null = null,
  targetDay: number | null = null
): WeeklyFoodStatus {
  const givenDates = new Map<string, string[]>()
  const perFood = new Map<string, WeeklyFoodCadence>()
  for (const food of weeklyFoods) {
    const dates = foodGiveDates(windowRows, food.name)
    givenDates.set(food.name, dates)
    perFood.set(food.name, cadenceFromDates(dates, food, targetDate, targetDay))
  }
  const targeted = [...perFood.values()].filter(c => c.target !== null)
  const givenCount = targeted.filter(c => c.met).length
  return {
    givenDates,
    perFood,
    givenCount,
    total: targeted.length,
    allGiven: targeted.length > 0 && givenCount === targeted.length,
  }
}

/** "Sun, Tue" for the given dose dates; null if none. */
export function formatWeekdays(dates: string[]): string | null {
  if (dates.length === 0) return null
  return dates.map(d => parseDateOnly(d).toLocaleDateString("en-US", { weekday: "short" })).join(", ")
}

/** "Given Sun, Tue" for gives on days other than targetDate; null if none. */
export function formatGivenTag(dates: string[], targetDate: string | null): string | null {
  const days = formatWeekdays(dates.filter(d => d !== targetDate))
  return days ? `Given ${days}` : null
}

export type WeeklyCheckAction = { kind: "write" } | { kind: "confirm"; message: string }

/**
 * Spec rule 7: adding a give asks first only when the food's gives on other
 * days already reach its target. Below target, any uncheck, a food with no
 * target, and a week that failed to load (status null) write straight through.
 */
export function weeklyFoodCheckAction(
  foodName: string,
  value: boolean,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): WeeklyCheckAction {
  if (!value || !status) return { kind: "write" }
  const target = status.perFood.get(foodName)?.target ?? null
  if (target === null) return { kind: "write" }
  const others = (status.givenDates.get(foodName) ?? []).filter(d => d !== targetDate)
  if (others.length < target) return { kind: "write" }
  return { kind: "confirm", message: `Already given ${formatWeekdays(others)}. Record another?` }
}

export type WeeklyGroupAction =
  | { kind: "write"; keys: string[]; value: boolean }
  | { kind: "confirm"; keys: string[]; message: string }

/**
 * Spec rule 12: a weekly group tap records today's give for members below
 * target (no target counts as below); with none, removes today's gives;
 * otherwise every member is at target elsewhere and none is checked today,
 * so it confirms with the union of their weekdays.
 */
export function weeklyGroupCheckKeys(
  foodNames: string[],
  checkedFoods: Record<string, boolean>,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): WeeklyGroupAction {
  const key = (name: string) => `morning-weekly-${name}`
  const others = (name: string) => (status?.givenDates.get(name) ?? []).filter(d => d !== targetDate)
  const belowTarget = (name: string) => {
    const target = status?.perFood.get(name)?.target ?? null
    return !status || target === null || others(name).length < target
  }
  const toRecord = foodNames.filter(n => !checkedFoods[key(n)] && belowTarget(n))
  if (toRecord.length > 0) return { kind: "write", keys: toRecord.map(key), value: true }
  const checkedToday = foodNames.filter(n => checkedFoods[key(n)])
  if (checkedToday.length > 0) return { kind: "write", keys: checkedToday.map(key), value: false }
  if (foodNames.length === 0) return { kind: "write", keys: [], value: true }
  const days = formatWeekdays([...new Set(foodNames.flatMap(others))].sort())
  return { kind: "confirm", keys: foodNames.map(key), message: `Already given ${days}. Record another?` }
}

/** How far back the Today tab can step, in calendar days. */
export const MAX_BACK_DAYS = 10

export type DayView =
  | { kind: "today"; date: string; week: number; day: number }
  | { kind: "past"; date: string; entry: DoseLogDay | null; status: DayStatus | null }
  | { kind: "upcoming"; week: number; day: number }

/**
 * Resolves the Today tab's navigator offset (calendar days from today) to
 * exactly one view. Past days are looked up by dose_date — never by
 * (week, day): a skipped day doesn't advance treatment position, so two
 * calendar days can share one position, and a position-keyed lookup
 * silently shows the wrong day's checks.
 */
export function resolveDayView(
  offset: number,
  today: string,
  anchor: { week: number; day: number },
  pastDays: Map<string, DoseLogDay>,
  fallbackSchedule: ParsedSchedule
): DayView {
  if (offset > 0) {
    return { kind: "upcoming", ...positionFromIndex(positionIndexOf(anchor.week, anchor.day) + 1) }
  }
  if (offset === 0) {
    return { kind: "today", date: today, week: anchor.week, day: anchor.day }
  }
  const date = addDays(today, offset)
  const entry = pastDays.get(date) ?? null
  return { kind: "past", date, entry, status: entry ? classifyDoseLogDay(entry, fallbackSchedule) : null }
}

export function dayNavBounds(
  offset: number,
  today: string,
  cycleStartDate: string
): { leftDisabled: boolean; rightDisabled: boolean } {
  const prev = offset - 1
  const leftDisabled = offset <= 0 && (prev < -MAX_BACK_DAYS || addDays(today, prev) < cycleStartDate)
  return { leftDisabled, rightDisabled: offset >= 1 }
}
