// Task 71 C: editing and deleting medications (Settings and Edit Foods). Pure, so it can be tested.
import type { Medication } from "./types"

export function deleteMedicationText(name: string): string {
  return `Delete ${name.trim() || "this medication"}? This removes it from your schedule.`
}

export function updateMedicationAt(list: Medication[], index: number, patch: Partial<Medication>): Medication[] {
  return list.map((m, i) => (i === index ? { ...m, ...patch } : m))
}

export function removeMedicationAt(list: Medication[], index: number): Medication[] {
  return list.filter((_, i) => i !== index)
}

/** Why the list can't be saved, or null. otherNames: the plan's food names. */
export function medicationsProblem(list: Medication[], otherNames: string[] = []): string | null {
  const seen = new Set(otherNames.map(n => n.trim().toLowerCase()))
  for (const m of list) {
    const name = m.name.trim()
    if (!name) return "Enter a name for each medication."
    if (!String(m.dose ?? "").trim()) return `Enter a dose for ${name}.`
    const key = name.toLowerCase()
    if (seen.has(key)) return `${name} is already in your plan.`
    seen.add(key)
  }
  return null
}
