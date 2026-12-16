// Task 71: "Times per day" for a medication is a fixed choice, so what is picked
// is exactly what is saved and shown again. Today has a morning and an evening
// session, so a medication is given in the morning, the evening, or both.
import type { Medication } from "./types"
import { getMedicationSessions } from "./schedule"

export type MedTimes = "morning" | "evening" | "both"

export const MED_TIMES_LABEL = "Times per day"

/** Every value the screens allow, with the frequency text that is stored for it. */
export const MED_TIMES_OPTIONS: ReadonlyArray<{ value: MedTimes; label: string; frequency: string }> = [
  { value: "morning", label: "1 per day (morning)", frequency: "once daily" },
  { value: "evening", label: "1 per day (evening)", frequency: "once daily in the evening" },
  { value: "both", label: "2 per day (morning and evening)", frequency: "twice daily" },
]

export function frequencyForTimes(times: MedTimes): string {
  return MED_TIMES_OPTIONS.find(o => o.value === times)!.frequency
}

/** The choice a stored frequency reads back as (a parsed "twice daily" or "2 per day" reads as 2 per day). */
export function timesForFrequency(frequency: string): MedTimes {
  const s = getMedicationSessions(frequency)
  return s.length === 2 ? "both" : s[0]
}

/** Sets the times per day. A frequency that already means the chosen value is kept as written. */
export function withTimes(med: Medication, times: MedTimes): Medication {
  return timesForFrequency(med.frequency) === times ? med : { ...med, frequency: frequencyForTimes(times) }
}
