// Buffer days: the explanation Today shows behind its ⓘ button, and the value shown
// before dosing starts (onboarding confirmation). Task 65B: one copy of the text, and
// the same calculation as Today (calculateBufferFromProgress, travel day included).
import type { ParsedSchedule } from "./types"
import { calculateBufferFromProgress, getTotalTreatmentWeeks, type BufferResult } from "./schedule"

export function getBufferInfoCopy(fliesToAppointments: boolean): string {
  const base =
    "Buffer days are the days between completing your final week of dosing and your next clinic appointment. " +
    "Your program requires at least 7 days on the final week's dose before your visit. " +
    "Buffer days show how much cushion you have — so you know you're on track. " +
    "Note: The day of your appointment"
  return fliesToAppointments
    ? base + " and the day before (for travel) are not counted as buffer days."
    : base + " is not counted as a buffer day."
}

/**
 * Buffer days from a starting position, before any dosing: the slowest food's week
 * and day, nothing completed yet on that day. Same function and arguments as Today.
 */
export function bufferAtStart(
  schedule: ParsedSchedule,
  appointmentDate: string | null,
  slowest: { week: number; day: number },
  fliesToAppointments: boolean
): BufferResult {
  return calculateBufferFromProgress(appointmentDate || null, getTotalTreatmentWeeks(schedule), slowest.week, slowest.day - 1, fliesToAppointments)
}

/** "3 buffer days", "2 days behind", or a dash when there is nothing to count from. */
export function bufferSummaryText(r: BufferResult): string {
  if (r.kind === "days") return `${r.count} buffer day${r.count !== 1 ? "s" : ""}`
  if (r.kind === "behind") return `${r.count} day${r.count !== 1 ? "s" : ""} behind`
  return "—"
}
