// Re-parse and New Cycle (fix round bug 9): medications never change unless the
// user chooses. The current list is kept by default; each difference the new
// parse finds is offered as an opt-in choice on the review screen.
import type { Medication } from "./types"

export type MedStatus =
  | "kept"      // in both, same dose and frequency
  | "changed"   // in both, the new plan gives a different dose, unit or frequency
  | "missing"   // in the current list, not in the new plan
  | "new"       // in the new plan, not in the current list

export interface MedRow {
  /** Stable key for UI state. */
  key: string
  status: MedStatus
  current: Medication | null
  parsed: Medication | null
  /** Default choice: true means the parsed value is used (changed/new) or the med is removed (missing). */
  defaultApply: boolean
}

function normName(n: string): string {
  return n.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim()
}

export function medNamesMatch(a: string, b: string): boolean {
  const na = normName(a)
  const nb = normName(b)
  if (!na || !nb) return false
  return na === nb || na.startsWith(nb + " ") || nb.startsWith(na + " ")
}

function normDose(m: Medication): string {
  return `${m.dose} ${m.unit}`.toLowerCase().replace(/\s+/g, "")
}

function normFreq(f: string): string {
  return f.toLowerCase().replace(/\s+/g, " ").trim()
}

/** True when the parsed med gives a different dose, unit or frequency. A blank parsed field is not a change. */
export function medDiffers(current: Medication, parsed: Medication): boolean {
  const pd = normDose(parsed)
  const curDoseOnly = current.dose.toLowerCase().replace(/\s+/g, "")
  // "5 mg" vs dose "5" with no unit is the same dose.
  const sameDose = pd === normDose(current) || (!parsed.unit.trim() && pd === curDoseOnly)
  if (pd && !sameDose) return true
  const pf = normFreq(parsed.frequency)
  return !!pf && pf !== normFreq(current.frequency)
}

/**
 * One row per medication in either list. When the family has no medications yet,
 * the new plan's medications are added by default (nothing to keep); otherwise every
 * difference defaults to keeping what is there.
 */
export function compareMedications(current: Medication[] | undefined, parsed: Medication[] | undefined): MedRow[] {
  const cur = current ?? []
  const next = parsed ?? []
  const used = new Set<number>()
  const rows: MedRow[] = []
  cur.forEach((c, i) => {
    const j = next.findIndex((p, k) => !used.has(k) && medNamesMatch(c.name, p.name))
    if (j === -1) {
      rows.push({ key: `cur-${i}`, status: "missing", current: c, parsed: null, defaultApply: false })
      return
    }
    used.add(j)
    const p = next[j]
    const status: MedStatus = medDiffers(c, p) ? "changed" : "kept"
    rows.push({ key: `cur-${i}`, status, current: c, parsed: p, defaultApply: false })
  })
  next.forEach((p, k) => {
    if (used.has(k)) return
    rows.push({ key: `new-${k}`, status: "new", current: null, parsed: p, defaultApply: cur.length === 0 })
  })
  return rows
}

/** Default choices, keyed by row key. */
export function defaultMedChoices(rows: MedRow[]): Record<string, boolean> {
  return Object.fromEntries(rows.map(r => [r.key, r.defaultApply]))
}

/**
 * The medication list to save. A kept or changed med keeps its current name, so
 * its daily check marks still match; only dose, unit and frequency take the new values.
 */
export function resolveMedications(rows: MedRow[], apply: Record<string, boolean>): Medication[] {
  const out: Medication[] = []
  for (const r of rows) {
    const on = apply[r.key] ?? r.defaultApply
    if (r.status === "kept") out.push(r.current!)
    else if (r.status === "changed") {
      const c = r.current!, p = r.parsed!
      out.push(on ? { name: c.name, dose: p.dose || c.dose, unit: p.unit || c.unit, frequency: p.frequency || c.frequency } : c)
    } else if (r.status === "missing") {
      if (!on) out.push(r.current!)
    } else if (on) out.push(r.parsed!)
  }
  return out
}

export function medLine(m: Medication): string {
  return [`${m.dose} ${m.unit}`.trim(), m.frequency].filter(Boolean).join(" · ")
}
