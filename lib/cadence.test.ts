import { describe, it, expect } from "vitest"
import { parseCadenceText, weeklyTarget, applyCadence, setWeeklyTarget, confirmCadence, cadenceLabel, cadenceReviewText } from "./cadence"
import { ParsedSchedule, WeeklyFood } from "./types"

const food = (extra: Partial<WeeklyFood> = {}): WeeklyFood => ({ name: "Chia", dose: 0.25, unit: "tsp", prepNote: null, ...extra })

describe("parseCadenceText", () => {
  const min = (count: number) => ({ cadence: { kind: "minPerWeek", count }, needsReview: false })
  const review = { cadence: { kind: "adHoc" }, needsReview: true }
  it.each([
    ["Weekly", min(1)],
    ["Once a week", min(1)],
    ["1x / week", min(1)],
    ["3 / Week", min(3)],
    ["3/week", min(3)],
    ["3x/week", min(3)],
    ["3 times a week", min(3)],
    ["2 per week", min(2)],
    ["Weekly Maintenance Foods:", min(1)],
    ["Up to 2 / week", { cadence: { kind: "maxPerWeek", count: 2 }, needsReview: false }],
    ["Days 1, 4", { cadence: { kind: "cycleDays", days: [1, 4] }, needsReview: false }],
    ["Every other day", review],
    ["3-5x/week", review],
    ["", review],
    ["8 / week", review],
    ["3 x weekly", min(3)],
    ["3x weekly", min(3)],
    ["2 times weekly", min(2)],
    ["3/wk", min(3)],
    ["3 / wk", min(3)],
    ["4 days a week", min(4)],
    ["4 days per week", min(4)],
    ["1 day a week", min(1)],
    ["7 days per week", min(7)],
    ["3 x Weekly Maintenance Foods:", min(3)],
    ["8x weekly", review],
    ["0/wk", review],
    ["8 days a week", review],
    ["3 days weekly", review],
    ["Up to 3 times weekly", review],
  ])("%s", (text, expected) => {
    expect(parseCadenceText(text)).toEqual(expected)
  })
  it("treats a missing header as ad hoc, flagged", () => {
    expect(parseCadenceText(undefined)).toEqual(review)
  })
})

describe("weeklyTarget", () => {
  it("is 1 when cadence is missing (schedules saved before Slice 1)", () => {
    expect(weeklyTarget(food())).toBe(1)
  })
  it("is the min-per-week count", () => {
    expect(weeklyTarget(food({ cadence: { kind: "minPerWeek", count: 3 } }))).toBe(3)
  })
  it("is null for max, cycle-day and ad hoc cadences", () => {
    expect(weeklyTarget(food({ cadence: { kind: "maxPerWeek", count: 2 } }))).toBeNull()
    expect(weeklyTarget(food({ cadence: { kind: "cycleDays", days: [1, 4] } }))).toBeNull()
    expect(weeklyTarget(food({ cadence: { kind: "adHoc" } }))).toBeNull()
  })
})

describe("applyCadence", () => {
  const schedule = (weeklyFoods: WeeklyFood[]): ParsedSchedule => ({ maintenanceFoods: [], weeklyFoods, treatmentFoods: [], recommendedFoods: [], medications: [] })
  it("sets cadence from cadenceText and flags only unrecognized headers", () => {
    const out = applyCadence(schedule([
      food({ name: "Pumpkin Seed", cadenceText: "3 / Week" }),
      food({ name: "Pine Nut", cadenceText: "Weekly" }),
      food({ name: "Odd", cadenceText: "Every other day" }),
    ]))
    expect(out.weeklyFoods[0]).toEqual(expect.objectContaining({ cadence: { kind: "minPerWeek", count: 3 }, cadenceText: "3 / Week" }))
    expect(out.weeklyFoods[0].cadenceNeedsReview).toBeUndefined()
    expect(out.weeklyFoods[1].cadence).toEqual({ kind: "minPerWeek", count: 1 })
    expect(out.weeklyFoods[2]).toEqual(expect.objectContaining({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
  })
  it("keeps a food with no header as ad hoc and flagged, never dropped", () => {
    const out = applyCadence(schedule([food()]))
    expect(out.weeklyFoods).toHaveLength(1)
    expect(out.weeklyFoods[0]).toEqual(expect.objectContaining({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
  })
  it("ignores a non-string cadenceText from the model", () => {
    const out = applyCadence(schedule([food({ cadenceText: 3 as unknown as string })]))
    expect(out.weeklyFoods[0].cadenceText).toBeUndefined()
    expect(out.weeklyFoods[0].cadenceNeedsReview).toBe(true)
  })
  it("leaves every other section untouched", () => {
    const s = { ...schedule([]), maintenanceFoods: [{ name: "Milk", dose: 1, unit: "ml", capped: true, prepNote: null }] }
    expect(applyCadence(s).maintenanceFoods).toBe(s.maintenanceFoods)
  })
})

describe("Edit Foods helpers", () => {
  it("setWeeklyTarget sets min per week and clears the flag", () => {
    const out = setWeeklyTarget(food({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }), 3)
    expect(out.cadence).toEqual({ kind: "minPerWeek", count: 3 })
    expect(out.cadenceNeedsReview).toBeUndefined()
  })
  it("setWeeklyTarget with null makes the food ad hoc", () => {
    expect(setWeeklyTarget(food(), null).cadence).toEqual({ kind: "adHoc" })
  })
  it("confirmCadence clears the flag and keeps the cadence", () => {
    const out = confirmCadence(food({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
    expect(out.cadence).toEqual({ kind: "adHoc" })
    expect(out.cadenceNeedsReview).toBeUndefined()
  })
})

describe("cadence labels", () => {
  it("names each cadence", () => {
    expect(cadenceLabel(food())).toBe("1 / week")
    expect(cadenceLabel(food({ cadence: { kind: "minPerWeek", count: 3 } }))).toBe("3 / week")
    expect(cadenceLabel(food({ cadence: { kind: "maxPerWeek", count: 2 } }))).toBe("Up to 2 / week")
    expect(cadenceLabel(food({ cadence: { kind: "cycleDays", days: [1, 4] } }))).toBe("Days 1, 4")
    expect(cadenceLabel(food({ cadence: { kind: "adHoc" } }))).toBe("No weekly target")
  })
  it("review text quotes the header, or says there was none", () => {
    expect(cadenceReviewText(food())).toBeNull()
    expect(cadenceReviewText(food({ cadenceNeedsReview: true, cadenceText: "Every other day" })))
      .toBe("Check this food: the notes said 'Every other day'")
    expect(cadenceReviewText(food({ cadenceNeedsReview: true })))
      .toBe("Check this food: the notes gave no times per week")
  })
})
