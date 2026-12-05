// families.visit_number holds the UPCOMING visit (Slice 2a, 2026-12-05).

export type VisitSource = "notes" | "suggested" | "none"

/**
 * Normalises a visit as written in notes or typed by hand. Numeric forms
 * ("Next visit: (Visit #12)", "Visit 12", "#12", "12") become "12"; text
 * names ("Tolerance Visit 1") are kept as written. Blank or non-text: undefined.
 */
export function cleanVisitText(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined
  const t = v
    .trim()
    .replace(/^next\s+visit\s*:?\s*/i, "")
    .replace(/^\((.*)\)$/, "$1")
    .trim()
  const numeric = t.match(/^(?:visit\s*)?#?\s*(\d+)$/i)
  if (numeric) return String(Number(numeric[1]))
  return t || undefined
}

/** Stored number plus one, for numbers only ("11" or "Visit 11" gives "12"). */
export function suggestNextVisit(prev: string | null | undefined): string | null {
  const m = (prev ?? "").trim().match(/^(?:visit\s*)?#?\s*(\d+)$/i)
  return m ? String(Number(m[1]) + 1) : null
}

/**
 * The upcoming visit after a Re-parse or New Cycle (both reset the cycle):
 * (1) the notes' explicit next-visit line, (2) otherwise the stored number
 * plus one, numbers only, (3) otherwise blank.
 */
export function resolveUpcomingVisit(
  fromNotes: string | undefined,
  previous: string | null
): { value: string | null; source: VisitSource } {
  const notes = cleanVisitText(fromNotes)
  if (notes) return { value: notes, source: "notes" }
  const suggested = suggestNextVisit(previous)
  if (suggested) return { value: suggested, source: "suggested" }
  return { value: null, source: "none" }
}

export function formatVisit(v: string): string {
  const t = v.trim()
  return /^\d+$/.test(t) ? `Visit ${t}` : t
}

export function upcomingVisitLabel(v: string | null): string | null {
  return v && v.trim() ? `Next: ${formatVisit(v)}` : null
}
