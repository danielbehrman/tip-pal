// D10: only known schedule fields are saved. The AI response is rebuilt field by
// field: unknown keys are dropped, types are coerced, strings are trimmed and capped.
import type { ParsedSchedule, MaintenanceFood, WeeklyFood, TreatmentFood, TreatmentWeek, RecommendedFood, Medication } from "../types"
import { applyCadence } from "../cadence"
import { cleanVisitText } from "../visitNumber"

const MAX_ITEMS = 100
const MAX_WEEKS = 60

function str(v: unknown, max = 120): string {
  return typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : ""
}
function optStr(v: unknown, max = 120): string | null {
  const s = str(v, max)
  return s ? s : null
}
function num(v: unknown): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? parseFloat(v) : NaN
  return Number.isFinite(n) && n >= 0 ? n : 0
}
function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}
function list<T>(v: unknown, pick: (o: Record<string, unknown>) => T | null, max = MAX_ITEMS): T[] {
  if (!Array.isArray(v)) return []
  const out: T[] = []
  for (const item of v.slice(0, max)) {
    const o = obj(item)
    const p = o ? pick(o) : null
    if (p) out.push(p)
  }
  return out
}

const maintenance = (o: Record<string, unknown>): MaintenanceFood | null => {
  const name = str(o.name)
  return name ? { name, dose: num(o.dose), unit: str(o.unit, 30), capped: o.capped === true, prepNote: optStr(o.prepNote, 200) } : null
}
const weekly = (o: Record<string, unknown>): WeeklyFood | null => {
  const name = str(o.name)
  if (!name) return null
  return { name, dose: num(o.dose), unit: str(o.unit, 30), prepNote: optStr(o.prepNote, 200), cadenceText: str(o.cadenceText, 60) }
}
const week = (o: Record<string, unknown>): TreatmentWeek | null => {
  const w = Math.round(num(o.week))
  return w >= 1 ? { week: w, dose: num(o.dose), unit: str(o.unit, 30), isFinal: o.isFinal === true } : null
}
const treatment = (o: Record<string, unknown>): TreatmentFood | null => {
  const name = str(o.name)
  return name ? { name, weeks: list(o.weeks, week, MAX_WEEKS) } : null
}
const recommended = (o: Record<string, unknown>): RecommendedFood | null => {
  const name = str(o.name)
  return name ? { name, dose: num(o.dose), unit: str(o.unit, 30), frequencyPerWeek: str(o.frequencyPerWeek, 20) } : null
}
const medication = (o: Record<string, unknown>): Medication | null => {
  const name = str(o.name)
  return name ? { name, dose: str(o.dose, 40), unit: str(o.unit, 30), frequency: str(o.frequency, 60) } : null
}

/** Returns null when the response is not a schedule (any required list missing). */
export function pickSchedule(raw: unknown): ParsedSchedule | null {
  const o = obj(raw)
  if (!o) return null
  for (const k of ["maintenanceFoods", "weeklyFoods", "treatmentFoods", "recommendedFoods", "medications"]) {
    if (!Array.isArray(o[k])) return null
  }
  const schedule: ParsedSchedule = {
    maintenanceFoods: list(o.maintenanceFoods, maintenance),
    weeklyFoods: list(o.weeklyFoods, weekly),
    treatmentFoods: list(o.treatmentFoods, treatment),
    recommendedFoods: list(o.recommendedFoods, recommended),
    medications: list(o.medications, medication),
  }
  const visit = cleanVisitText(o.visitNumber)
  if (visit && visit.length <= 40) schedule.visitNumber = visit
  const next = cleanVisitText(o.nextVisitNumber)
  if (next && next.length <= 40) schedule.nextVisitNumber = next
  const date = str(o.appointmentDate, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && !isNaN(Date.parse(date))) schedule.appointmentDate = date
  const withCadence = applyCadence(schedule)
  // applyCadence keeps every key it was given; re-set nextVisitNumber explicitly (DA2).
  return { ...withCadence, nextVisitNumber: schedule.nextVisitNumber }
}
