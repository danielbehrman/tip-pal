import { Cadence, ParsedSchedule, WeeklyFood } from "./types"

// Spec rule 13: app code, not the model, turns a section header into a cadence.
const PER_WEEK = String.raw`\s*(?:x|times)?\s*(?:\/|per|a)\s*week`

export function parseCadenceText(text: string | null | undefined): { cadence: Cadence; needsReview: boolean } {
  const t = (text ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/:$/, "")
    .replace(/( maintenance)?( foods?)?$/, "")
    .trim()
  const inWeek = (n: number) => Number.isInteger(n) && n >= 1 && n <= 7
  const flagged = { cadence: { kind: "adHoc" } as Cadence, needsReview: true }

  if (t === "weekly" || /^once (a|per) week$/.test(t)) {
    return { cadence: { kind: "minPerWeek", count: 1 }, needsReview: false }
  }
  const upTo = t.match(new RegExp(`^up to (\\d+)${PER_WEEK}$`))
  if (upTo) {
    const n = Number(upTo[1])
    return inWeek(n) ? { cadence: { kind: "maxPerWeek", count: n }, needsReview: false } : flagged
  }
  const days = t.match(/^days? (\d+(?:\s*(?:,|and|&)\s*\d+)*)$/)
  if (days) {
    const list = days[1].split(/\s*(?:,|and|&)\s*/).map(Number)
    return list.every(inWeek)
      ? { cadence: { kind: "cycleDays", days: [...new Set(list)].sort((a, b) => a - b) }, needsReview: false }
      : flagged
  }
  const perWeek =
    t.match(new RegExp(`^(\\d+)${PER_WEEK}$`)) ??
    t.match(/^(\d+)\s*(?:(?:x|times)\s*weekly|\/\s*wk|days? (?:a|per) week)$/)
  if (perWeek && inWeek(Number(perWeek[1]))) {
    return { cadence: { kind: "minPerWeek", count: Number(perWeek[1]) }, needsReview: false }
  }
  return flagged
}

/** Gives per cycle week the food should get, or null when it has no target (ad hoc). */
export function weeklyTarget(food: WeeklyFood): number | null {
  const cadence = food.cadence ?? { kind: "minPerWeek", count: 1 }
  return cadence.kind === "minPerWeek" ? cadence.count : null
}

/** Runs after the model parse: sets cadence and the review flag on every weekly food. */
export function applyCadence(schedule: ParsedSchedule): ParsedSchedule {
  return {
    ...schedule,
    weeklyFoods: schedule.weeklyFoods.map(food => {
      const text = typeof food.cadenceText === "string" ? food.cadenceText.trim() : ""
      const { cadence, needsReview } = parseCadenceText(text)
      return { ...food, cadence, cadenceText: text || undefined, cadenceNeedsReview: needsReview || undefined }
    }),
  }
}

/** Edit Foods "Times per week": a number sets a target, blank (null) makes it ad hoc. Clears the flag. */
export function setWeeklyTarget(food: WeeklyFood, target: number | null): WeeklyFood {
  const cadence: Cadence = target === null ? { kind: "adHoc" } : { kind: "minPerWeek", count: target }
  return { ...food, cadence, cadenceNeedsReview: undefined }
}

/** Edit Foods "Looks right": keep the cadence, clear the flag. */
export function confirmCadence(food: WeeklyFood): WeeklyFood {
  return { ...food, cadenceNeedsReview: undefined }
}

/** Read-only cadence text for the parse review screens. */
export function cadenceLabel(food: WeeklyFood): string {
  const cadence = food.cadence ?? { kind: "minPerWeek", count: 1 }
  switch (cadence.kind) {
    case "minPerWeek": return `${cadence.count} / week`
    case "maxPerWeek": return `Up to ${cadence.count} / week`
    case "cycleDays": return `Days ${cadence.days.join(", ")}`
    case "adHoc": return "No weekly target"
  }
}

export function cadenceReviewText(food: WeeklyFood): string | null {
  if (!food.cadenceNeedsReview) return null
  return food.cadenceText
    ? `Check this food: the notes said '${food.cadenceText}'`
    : "Check this food: the notes gave no times per week"
}
