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

// Task 72: a note when an edit or delete would leave today's check marks unused.
// Check marks are keyed by session and name ("morning-med-Name"), so a new name or
// a new times per day no longer matches them. Dose and unit are not in the key.
export const CHECKED_TODAY_NOTE =
  "You already checked this one today. Changing its name or times per day means today's check marks no longer count, so it may look not given."

/** True when today's dose log has a check for this medication (morning or evening). */
export function medCheckedToday(med: Medication, checkedToday: Record<string, boolean>): boolean {
  return !!(checkedToday[`morning-med-${med.name}`] || checkedToday[`evening-med-${med.name}`])
}

/** Rows still on screen, as indexes into the saved list. Starts as every row; a delete removes its entry. */
export function allRows(saved: Medication[]): number[] {
  return saved.map((_, i) => i)
}

/**
 * Saved medications checked today whose name or times per day the edit changes.
 * kept[j] is the saved index of on-screen row j (rows added on this screen come after them).
 * Deleted rows are not included: the delete confirmation already showed the note.
 */
export function editsNeedingNote(
  saved: Medication[],
  kept: number[],
  current: Medication[],
  checkedToday: Record<string, boolean>,
  sessionsOf: (frequency: string) => string[]
): string[] {
  const out: string[] = []
  kept.forEach((savedIndex, j) => {
    const s = saved[savedIndex]
    const c = current[j]
    if (!s || !c || !medCheckedToday(s, checkedToday)) return
    const renamed = c.name.trim() !== s.name.trim()
    const retimed = sessionsOf(c.frequency).join() !== sessionsOf(s.frequency).join()
    if (renamed || retimed) out.push(s.name)
  })
  return out
}

/** Task 72: shown in the Save changes? sheet when Cancel is chosen on the note. */
export const NOTE_CANCELLED_TEXT = "Not saved."
