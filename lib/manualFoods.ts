// D9: add foods and medications by hand, including on a new account with no parse.
import type { ParsedSchedule } from "./types"
import { setWeeklyTarget } from "./cadence"

export type AddKind = "daily" | "weekly" | "treatment" | "medication"

export interface AddInput {
  kind: AddKind
  name: string
  dose: string
  unit: string
  /** Weekly only: 1 to 7. Blank means 1. */
  timesPerWeek?: string
  /** Medication only, e.g. "once daily". Blank means "once daily". */
  frequency?: string
}

export function emptySchedule(): ParsedSchedule {
  return { maintenanceFoods: [], weeklyFoods: [], treatmentFoods: [], recommendedFoods: [], medications: [] }
}

function allNames(s: ParsedSchedule): string[] {
  return [
    ...s.maintenanceFoods.map(f => f.name),
    ...s.weeklyFoods.map(f => f.name),
    ...s.treatmentFoods.map(f => f.name),
    ...(s.recommendedFoods ?? []).map(f => f.name),
    ...(s.medications ?? []).map(m => m.name),
  ]
}

export type AddResult = { ok: true; schedule: ParsedSchedule } | { ok: false; error: string }

/**
 * Treatment foods can be added only before onboarding is done: a treatment food
 * added mid-cycle would need a starting position, which is out of scope.
 */
export function addToSchedule(s: ParsedSchedule, input: AddInput, opts: { allowTreatment: boolean }): AddResult {
  const name = input.name.trim().slice(0, 120)
  if (!name) return { ok: false, error: "Enter a name." }
  if (allNames(s).some(n => n.trim().toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: `${name} is already in your plan.` }
  }
  const unit = input.unit.trim().slice(0, 30)

  if (input.kind === "medication") {
    const dose = input.dose.trim().slice(0, 40)
    if (!dose) return { ok: false, error: "Enter a dose, for example 5." }
    const frequency = (input.frequency ?? "").trim().slice(0, 60) || "once daily"
    return { ok: true, schedule: { ...s, medications: [...(s.medications ?? []), { name, dose, unit, frequency }] } }
  }

  const dose = Number(input.dose.trim())
  if (input.dose.trim() === "" || !Number.isFinite(dose) || dose < 0) return { ok: false, error: "Enter the dose as a number, for example 1 or 0.5." }

  if (input.kind === "daily") {
    return { ok: true, schedule: { ...s, maintenanceFoods: [...s.maintenanceFoods, { name, dose, unit, capped: false, prepNote: null }] } }
  }
  if (input.kind === "weekly") {
    const raw = (input.timesPerWeek ?? "").trim()
    const times = raw === "" ? 1 : Number(raw)
    if (!Number.isInteger(times) || times < 1 || times > 7) return { ok: false, error: "Times per week must be a whole number from 1 to 7." }
    const food = setWeeklyTarget({ name, dose, unit, prepNote: null }, times)
    return { ok: true, schedule: { ...s, weeklyFoods: [...s.weeklyFoods, food] } }
  }
  if (!opts.allowTreatment) return { ok: false, error: "Treatment foods can be added only during setup. Use New food cycle to change them." }
  return {
    ok: true,
    schedule: { ...s, treatmentFoods: [...s.treatmentFoods, { name, weeks: [{ week: 1, dose, unit, isFinal: false }] }] },
  }
}
