import { describe, it, expect } from "vitest"
import { applyCrossCategoryCredit, treatmentRampDone, treatmentRampActive, advanceRampStepState, getRampOverrides, advanceProgressForDay, resolveRampAfterAdvance, finalizeDayRamp, calculateBufferFromProgress, todayDateString, addDays, advanceFoodProgress, classifyDoseLogDay, recomputeFoodProgressFromHistory, formatDateOnly, isSyntheticGapTimestamp, resolveDayView, dayNavBounds, getWeekWindow, getWeeklyFoodStatus, getWeeklyFoodCadence, weeklyBehindLabel, formatGivenTag, weeklyFoodCheckAction, weeklyGroupCheckKeys, getGlobalPosition, countsTowardRampDay } from "./schedule"
import { RecommendedFood, ReactionRamp, RampTreatmentFood, RampMaintenanceFood, ParsedSchedule, FoodProgress, DoseLogDay, WeeklyFood } from "./types"

const recommendedFoods: RecommendedFood[] = [
  { name: "Pea Protein", dose: 1, unit: "tsp", frequencyPerWeek: "3-5" },
  { name: "Chia Seeds", dose: 1, unit: "tsp", frequencyPerWeek: "3-5" },
]

describe("applyCrossCategoryCredit", () => {
  it("credits a matching food on check", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-Pea Protein", true, false)
    expect(result).toEqual({ "1": { "Pea Protein": 1 } })
  })

  it("debits a matching food on uncheck", () => {
    const counts = { "1": { "Pea Protein": 2 } }
    const result = applyCrossCategoryCredit(recommendedFoods, counts, "1", "morning-Pea Protein", false, true)
    expect(result).toEqual({ "1": { "Pea Protein": 1 } })
  })

  it("returns null when the food name does not match any recommended food", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-Sunflower Butter", true, false)
    expect(result).toBeNull()
  })

  it("skips morning medication keys", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-med-Pea Protein", true, false)
    expect(result).toBeNull()
  })

  it("skips evening medication keys", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "evening-med-Chia Seeds", true, false)
    expect(result).toBeNull()
  })

  it("applies the transition guard — no-op when val equals wasChecked", () => {
    // This is the case that prevents a bulk group-check from double-crediting
    // members that were already at the target state in a partial-check group.
    const counts = { "1": { "Pea Protein": 1 } }
    const result = applyCrossCategoryCredit(recommendedFoods, counts, "1", "morning-Pea Protein", true, true)
    expect(result).toBeNull()
  })

  it("floors the count at 0 — cannot go negative", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-Pea Protein", false, true)
    expect(result).toEqual({ "1": { "Pea Protein": 0 } })
  })

  it("matches case-insensitively but stores under the recommendedFoods entry's canonical casing", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "evening-pea protein", true, false)
    expect(result).toEqual({ "1": { "Pea Protein": 1 } })
  })

  it("matches weekly foods (morning-weekly- prefix)", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-weekly-Chia Seeds", true, false)
    expect(result).toEqual({ "1": { "Chia Seeds": 1 } })
  })

  it("matches treatment (evening-) foods, confirming category-independence", () => {
    const result = applyCrossCategoryCredit(recommendedFoods, {}, "1", "evening-Chia Seeds", true, false)
    expect(result).toEqual({ "1": { "Chia Seeds": 1 } })
  })

  it("does not mutate the input counts object", () => {
    const counts = { "1": { "Pea Protein": 1 } }
    applyCrossCategoryCredit(recommendedFoods, counts, "1", "morning-Pea Protein", true, false)
    expect(counts).toEqual({ "1": { "Pea Protein": 1 } })
  })

  it("scopes credit to the given weekKey, leaving other weeks untouched", () => {
    const counts = { "1": { "Pea Protein": 3 } }
    const result = applyCrossCategoryCredit(recommendedFoods, counts, "2", "morning-Pea Protein", true, false)
    expect(result).toEqual({ "1": { "Pea Protein": 3 }, "2": { "Pea Protein": 1 } })
  })

  it("regression: sequential calls within a bulk group-check must thread each call's output into the next, or deltas are lost", () => {
    // Mirrors FoodGroupRow.handleGroupCheck firing onCheck once per member,
    // synchronously, in one tick — this is why the caller must feed each call's
    // return value into the next (via a ref), not call every member against the
    // same pre-batch counts snapshot.
    let counts: Record<string, Record<string, number>> = {}

    const afterFirst = applyCrossCategoryCredit(recommendedFoods, counts, "1", "morning-Pea Protein", true, false)
    expect(afterFirst).not.toBeNull()
    counts = afterFirst!

    const afterSecond = applyCrossCategoryCredit(recommendedFoods, counts, "1", "morning-Chia Seeds", true, false)
    expect(afterSecond).not.toBeNull()
    counts = afterSecond!

    expect(counts).toEqual({ "1": { "Pea Protein": 1, "Chia Seeds": 1 } })

    // The bug this guards against: computing both calls against the *original*
    // stale snapshot instead of threading the output would silently drop one.
    const staleBoth = applyCrossCategoryCredit(recommendedFoods, {}, "1", "morning-Chia Seeds", true, false)
    expect(staleBoth).not.toEqual(counts)
  })
})

function makeTreatmentFood(overrides: Partial<RampTreatmentFood> = {}): RampTreatmentFood {
  return {
    name: "Peanut Gelatin",
    steps: [{ dose: 10, unit: "ml", days: 3 }, { dose: 20, unit: "ml", days: 3 }],
    returnDose: 30,
    returnUnit: "ml",
    wasCapped: false,
    currentStep: 0,
    daysInStep: 0,
    complete: false,
    ...overrides,
  }
}

function makeMaintenanceFood(overrides: Partial<RampMaintenanceFood> = {}): RampMaintenanceFood {
  return {
    name: "Denatured Donkey Milk",
    steps: [{ dose: 60, unit: "ml", days: 5 }],
    currentStep: 0,
    daysInStep: 0,
    complete: false,
    ...overrides,
  }
}

function makeRamp(overrides: Partial<ReactionRamp> = {}): ReactionRamp {
  return {
    active: true,
    startedAt: "2026-08-01T00:00:00.000Z",
    rampDay: 0,
    startedAtWeek: 3,
    startedAtDay: 2,
    treatmentFoods: [makeTreatmentFood()],
    maintenanceFoods: [],
    ...overrides,
  }
}

describe("treatmentRampDone", () => {
  it("is false when at least one treatment food is incomplete", () => {
    expect(treatmentRampDone(makeRamp())).toBe(false)
  })

  it("is true when every treatment food is complete", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: true })] })
    expect(treatmentRampDone(ramp)).toBe(true)
  })

  it("is true when there are no treatment foods in the ramp", () => {
    expect(treatmentRampDone(makeRamp({ treatmentFoods: [] }))).toBe(true)
  })
})

describe("treatmentRampActive", () => {
  it("is false for a null ramp", () => {
    expect(treatmentRampActive(null)).toBe(false)
  })

  it("is true when ramp is active and treatment side isn't done", () => {
    expect(treatmentRampActive(makeRamp())).toBe(true)
  })

  it("is false once treatment side is done, even if ramp.active is still true (maintenance tail)", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: true })] })
    expect(treatmentRampActive(ramp)).toBe(false)
  })

  it("is false when ramp.active is false", () => {
    expect(treatmentRampActive(makeRamp({ active: false }))).toBe(false)
  })
})

describe("advanceRampStepState", () => {
  it("increments daysInStep without rolling when below the step's day count", () => {
    const result = advanceRampStepState(makeTreatmentFood({ daysInStep: 0 }))
    expect(result).toEqual({ currentStep: 0, daysInStep: 1, complete: false })
  })

  it("rolls to the next step and resets daysInStep when the step's day count is reached", () => {
    const result = advanceRampStepState(makeTreatmentFood({ currentStep: 0, daysInStep: 2 }))
    expect(result).toEqual({ currentStep: 1, daysInStep: 0, complete: false })
  })

  it("marks complete when the last step's day count is reached", () => {
    const result = advanceRampStepState(makeTreatmentFood({ currentStep: 1, daysInStep: 2 }))
    expect(result).toEqual({ currentStep: 1, daysInStep: 3, complete: true })
  })

  it("is a no-op once already complete", () => {
    const result = advanceRampStepState(makeTreatmentFood({ complete: true, currentStep: 1, daysInStep: 3 }))
    expect(result).toEqual({ currentStep: 1, daysInStep: 3, complete: true })
  })

  it("works identically for a maintenance food (shared shape)", () => {
    const result = advanceRampStepState(makeMaintenanceFood({ daysInStep: 4 }))
    expect(result).toEqual({ currentStep: 0, daysInStep: 5, complete: true })
  })
})

describe("getRampOverrides", () => {
  it("returns empty maps for a null ramp", () => {
    const { treatment, maintenance } = getRampOverrides(null)
    expect(treatment.size).toBe(0)
    expect(maintenance.size).toBe(0)
  })

  it("returns empty maps for an inactive ramp", () => {
    const { treatment, maintenance } = getRampOverrides(makeRamp({ active: false }))
    expect(treatment.size).toBe(0)
    expect(maintenance.size).toBe(0)
  })

  it("overrides a stepping treatment food with its current step's dose, unit, and wasCapped", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ wasCapped: true })] })
    const { treatment } = getRampOverrides(ramp)
    expect(treatment.get("Peanut Gelatin")).toEqual({ dose: 10, unit: "ml", capped: true })
  })

  it("holds a completed treatment food at returnDose while siblings are still stepping", () => {
    const ramp = makeRamp({
      treatmentFoods: [
        makeTreatmentFood({ name: "Peanut Gelatin", complete: true, wasCapped: true }),
        makeTreatmentFood({ name: "Cashew", complete: false }),
      ],
    })
    const { treatment } = getRampOverrides(ramp)
    expect(treatment.get("Peanut Gelatin")).toEqual({ dose: 30, unit: "ml", capped: true })
    expect(treatment.get("Cashew")).toEqual({ dose: 10, unit: "ml", capped: false })
  })

  it("removes all treatment overrides once every treatment food is complete, even for foods still holding at returnDose", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: true })] })
    const { treatment } = getRampOverrides(ramp)
    expect(treatment.size).toBe(0)
  })

  it("overrides a stepping maintenance food with its current step's dose and unit, no capped field", () => {
    const ramp = makeRamp({ maintenanceFoods: [makeMaintenanceFood()] })
    const { maintenance } = getRampOverrides(ramp)
    expect(maintenance.get("Denatured Donkey Milk")).toEqual({ dose: 60, unit: "ml" })
  })

  it("excludes a completed maintenance food from overrides", () => {
    const ramp = makeRamp({ maintenanceFoods: [makeMaintenanceFood({ complete: true })] })
    const { maintenance } = getRampOverrides(ramp)
    expect(maintenance.has("Denatured Donkey Milk")).toBe(false)
  })

  it("keeps maintenance overrides active even after the treatment side is fully done", () => {
    const ramp = makeRamp({
      treatmentFoods: [makeTreatmentFood({ complete: true })],
      maintenanceFoods: [makeMaintenanceFood()],
    })
    const { treatment, maintenance } = getRampOverrides(ramp)
    expect(treatment.size).toBe(0)
    expect(maintenance.get("Denatured Donkey Milk")).toEqual({ dose: 60, unit: "ml" })
  })

  it("produces zero maintenance overrides for an inactive ramp, even with a non-complete maintenance food", () => {
    const ramp = makeRamp({ active: false, maintenanceFoods: [makeMaintenanceFood()] })
    const { treatment, maintenance } = getRampOverrides(ramp)
    expect(treatment.size).toBe(0)
    expect(maintenance.size).toBe(0)
  })
})

function makeSchedule(treatmentFoodNames: string[]): ParsedSchedule {
  return {
    maintenanceFoods: [],
    weeklyFoods: [],
    treatmentFoods: treatmentFoodNames.map(name => ({
      name,
      weeks: [{ week: 1, dose: 10, unit: "ml", isFinal: false }],
    })),
  }
}

function makeFoodProgress(overrides: Partial<FoodProgress> = {}): FoodProgress {
  return {
    foodName: "Cashew",
    week: 1,
    day: 3,
    completedDays: 2,
    lastCompletedAt: null,
    anchorWeek: 1,
    anchorDay: 1,
    anchorAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

describe("advanceProgressForDay", () => {
  it("advances foodProgress (day+1) for a checked treatment food not in the ramp, leaving ramp arrays untouched for it", () => {
    const schedule = makeSchedule(["Cashew"])
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin" })] })
    const progress = new Map([["Cashew", makeFoodProgress()]])
    const checkedFoods = { "evening-Cashew": true }

    const result = advanceProgressForDay(schedule, checkedFoods, progress, ramp, "2026-08-15T12:00:00.000Z")

    expect(result.updatedProgress.get("Cashew")).toEqual({
      foodName: "Cashew",
      week: 1,
      day: 4,
      completedDays: 3,
      lastCompletedAt: "2026-08-15T12:00:00.000Z",
      anchorWeek: 1,
      anchorDay: 1,
      anchorAt: "2026-01-01T00:00:00.000Z",
    })
    expect(result.updatedRampTreatmentFoods).toEqual(ramp.treatmentFoods)
  })

  it("rolls a checked non-ramp treatment food to the next week at day 7 completion", () => {
    const schedule = makeSchedule(["Cashew"])
    const progress = new Map([["Cashew", makeFoodProgress({ week: 2, day: 7, completedDays: 6 })]])
    const checkedFoods = { "evening-Cashew": true }

    const result = advanceProgressForDay(schedule, checkedFoods, progress, null, "2026-08-15T12:00:00.000Z")

    expect(result.updatedProgress.get("Cashew")).toEqual({
      foodName: "Cashew",
      week: 3,
      day: 1,
      completedDays: 0,
      lastCompletedAt: "2026-08-15T12:00:00.000Z",
      anchorWeek: 1,
      anchorDay: 1,
      anchorAt: "2026-01-01T00:00:00.000Z",
    })
  })

  it("freezes foodProgress and instead advances the ramp step for a checked treatment food in an active, incomplete ramp entry", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const ramp = makeRamp({
      treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 0 })],
    })
    const originalProgress = makeFoodProgress({ foodName: "Peanut Gelatin" })
    const progress = new Map([["Peanut Gelatin", originalProgress]])
    const checkedFoods = { "evening-Peanut Gelatin": true }

    const result = advanceProgressForDay(schedule, checkedFoods, progress, ramp, "2026-08-15T12:00:00.000Z")

    expect(result.updatedProgress.get("Peanut Gelatin")).toEqual(originalProgress)
    expect(result.updatedRampTreatmentFoods[0]).toEqual(
      expect.objectContaining({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 1, complete: false })
    )
  })

  it("advances neither foodProgress nor any ramp entry for an unchecked treatment food", () => {
    const schedule = makeSchedule(["Cashew", "Peanut Gelatin"])
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin" })] })
    const progress = new Map([
      ["Cashew", makeFoodProgress({ foodName: "Cashew" })],
      ["Peanut Gelatin", makeFoodProgress({ foodName: "Peanut Gelatin" })],
    ])
    const checkedFoods = {}

    const result = advanceProgressForDay(schedule, checkedFoods, progress, ramp, "2026-08-15T12:00:00.000Z")

    expect(result.updatedProgress.get("Cashew")).toEqual(progress.get("Cashew"))
    expect(result.updatedProgress.get("Peanut Gelatin")).toEqual(progress.get("Peanut Gelatin"))
    expect(result.updatedRampTreatmentFoods).toEqual(ramp.treatmentFoods)
  })

  it("advances a checked, incomplete maintenance ramp food's step; leaves a complete one alone; leaves an unchecked one alone", () => {
    const schedule = makeSchedule([])
    const ramp = makeRamp({
      treatmentFoods: [],
      maintenanceFoods: [
        makeMaintenanceFood({ name: "A", complete: false, currentStep: 0, daysInStep: 0 }),
        makeMaintenanceFood({ name: "B", complete: true, currentStep: 0, daysInStep: 4 }),
        makeMaintenanceFood({ name: "C", complete: false, currentStep: 0, daysInStep: 0 }),
      ],
    })
    const checkedFoods = { "morning-A": true, "morning-B": true }

    const result = advanceProgressForDay(schedule, checkedFoods, new Map(), ramp, "2026-08-15T12:00:00.000Z")

    expect(result.updatedRampMaintenanceFoods.find(f => f.name === "A")).toEqual(
      expect.objectContaining({ name: "A", currentStep: 0, daysInStep: 1, complete: false })
    )
    expect(result.updatedRampMaintenanceFoods.find(f => f.name === "B")).toEqual(
      ramp.maintenanceFoods.find(f => f.name === "B")
    )
    expect(result.updatedRampMaintenanceFoods.find(f => f.name === "C")).toEqual(
      ramp.maintenanceFoods.find(f => f.name === "C")
    )
  })

  it("with ramp: null, only advances foodProgress for checked treatment foods and returns empty ramp arrays", () => {
    const schedule = makeSchedule(["Cashew"])
    const progress = new Map([["Cashew", makeFoodProgress()]])
    const checkedFoods = { "evening-Cashew": true }

    const result = advanceProgressForDay(schedule, checkedFoods, progress, null, "2026-08-15T12:00:00.000Z")

    expect(result.updatedProgress.get("Cashew")).toEqual({
      foodName: "Cashew",
      week: 1,
      day: 4,
      completedDays: 3,
      lastCompletedAt: "2026-08-15T12:00:00.000Z",
      anchorWeek: 1,
      anchorDay: 1,
      anchorAt: "2026-01-01T00:00:00.000Z",
    })
    expect(result.updatedRampTreatmentFoods).toEqual([])
    expect(result.updatedRampMaintenanceFoods).toEqual([])
  })

  it("advances real foodProgress (not the frozen ramp step) for a checked treatment food when ramp.active is true but the treatment side is already done — the maintenance-tail case", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const ramp = makeRamp({
      active: true,
      treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin", complete: true })],
    })
    const originalProgress = makeFoodProgress({ foodName: "Peanut Gelatin", week: 1, day: 3, completedDays: 2 })
    const progress = new Map([["Peanut Gelatin", originalProgress]])
    const checkedFoods = { "evening-Peanut Gelatin": true }

    const result = advanceProgressForDay(schedule, checkedFoods, progress, ramp, "2026-08-15T12:00:00.000Z")

    // treatmentRampActive(ramp) is false here (treatmentRampDone is true), even though
    // ramp.active is true — this is the maintenance-tail condition. Real dosing position
    // must advance, not freeze against the (already-finished) ramp step.
    expect(result.updatedProgress.get("Peanut Gelatin")).toEqual({
      foodName: "Peanut Gelatin",
      week: 1,
      day: 4,
      completedDays: 3,
      lastCompletedAt: "2026-08-15T12:00:00.000Z",
      anchorWeek: 1,
      anchorDay: 1,
      anchorAt: "2026-01-01T00:00:00.000Z",
    })
    expect(result.updatedRampTreatmentFoods).toEqual(ramp.treatmentFoods)
  })
})

describe("resolveRampAfterAdvance", () => {
  it("justFinishedTreatment is true when wasTreatmentRampActive was true and the resulting treatment side is now done", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: false })] })
    const updatedTreatmentFoods = [makeTreatmentFood({ complete: true })]

    const result = resolveRampAfterAdvance(ramp, updatedTreatmentFoods, [], true)

    expect(result.justFinishedTreatment).toBe(true)
  })

  it("justFinishedTreatment is false (no double-fire) when the treatment side was already done going in", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: true })] })
    const updatedTreatmentFoods = [makeTreatmentFood({ complete: true })]

    // wasTreatmentRampActive is false here because treatmentRampActive() is already
    // false once the treatment side is done — exactly what the caller would have
    // computed before this call.
    const result = resolveRampAfterAdvance(ramp, updatedTreatmentFoods, [], false)

    expect(result.justFinishedTreatment).toBe(false)
  })

  it("justFinishedTreatment is false when wasTreatmentRampActive is true but the treatment side is still in progress (another treatment food in the array is still incomplete)", () => {
    const ramp = makeRamp({
      treatmentFoods: [
        makeTreatmentFood({ name: "Peanut Gelatin", complete: false }),
        makeTreatmentFood({ name: "Cashew", complete: false }),
      ],
    })
    const updatedTreatmentFoods = [
      makeTreatmentFood({ name: "Peanut Gelatin", complete: true }),
      makeTreatmentFood({ name: "Cashew", complete: false }),
    ]

    // Distinct from "no double-fire" above: here the treatment side genuinely has not
    // finished yet (Cashew still incomplete), rather than having already been done
    // going in.
    const result = resolveRampAfterAdvance(ramp, updatedTreatmentFoods, [], true)

    expect(result.justFinishedTreatment).toBe(false)
  })

  it("fullyDone is false when treatment is done but maintenance is not", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: false })] })
    const updatedTreatmentFoods = [makeTreatmentFood({ complete: true })]
    const updatedMaintenanceFoods = [makeMaintenanceFood({ complete: false })]

    const result = resolveRampAfterAdvance(ramp, updatedTreatmentFoods, updatedMaintenanceFoods, true)

    expect(result.fullyDone).toBe(false)
  })

  it("fullyDone is true only when both treatment and maintenance are done", () => {
    const ramp = makeRamp({ treatmentFoods: [makeTreatmentFood({ complete: false })] })
    const updatedTreatmentFoods = [makeTreatmentFood({ complete: true })]
    const updatedMaintenanceFoods = [makeMaintenanceFood({ complete: true })]

    const result = resolveRampAfterAdvance(ramp, updatedTreatmentFoods, updatedMaintenanceFoods, true)

    expect(result.fullyDone).toBe(true)
  })

  it("increments rampDay only when ramp.active was true", () => {
    const activeRamp = makeRamp({ active: true, rampDay: 3 })
    const activeResult = resolveRampAfterAdvance(activeRamp, activeRamp.treatmentFoods, activeRamp.maintenanceFoods, true)
    expect(activeResult.nextRamp.rampDay).toBe(4)

    const inactiveRamp = makeRamp({ active: false, rampDay: 3 })
    const inactiveResult = resolveRampAfterAdvance(inactiveRamp, inactiveRamp.treatmentFoods, inactiveRamp.maintenanceFoods, false)
    expect(inactiveResult.nextRamp.rampDay).toBe(3)
  })
})

describe("finalizeDayRamp", () => {
  it("returns updatedRamp: null and justFinishedTreatment: false when there is no active ramp", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const result = finalizeDayRamp(schedule, { "evening-Peanut Gelatin": true }, null, "2026-08-15T19:00:00.000Z")
    expect(result.updatedRamp).toBeNull()
    expect(result.justFinishedTreatment).toBe(false)
    expect(result.finishedEntry).toBeNull()
  })

  it("advances a ramp-controlled food's step when its evening checkbox was checked that day", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const ramp = makeRamp({
      treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 0 })],
    })
    const result = finalizeDayRamp(schedule, { "evening-Peanut Gelatin": true }, ramp, "2026-08-15T19:00:00.000Z")
    expect(result.updatedRamp?.treatmentFoods[0]).toEqual(
      expect.objectContaining({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 1, complete: false })
    )
  })

  it("leaves the ramp untouched when nothing relevant was checked that day", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const ramp = makeRamp({
      treatmentFoods: [makeTreatmentFood({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 2 })],
    })
    const result = finalizeDayRamp(schedule, {}, ramp, "2026-08-15T19:00:00.000Z")
    expect(result.updatedRamp?.treatmentFoods[0]).toEqual(
      expect.objectContaining({ name: "Peanut Gelatin", currentStep: 0, daysInStep: 2 })
    )
    expect(result.justFinishedTreatment).toBe(false)
  })

  it("reports justFinishedTreatment and a finishedEntry when the day's advance completes the treatment side", () => {
    const schedule = makeSchedule(["Peanut Gelatin"])
    const ramp = makeRamp({
      startedAt: "2026-08-01T00:00:00.000Z",
      rampDay: 6,
      treatmentFoods: [
        makeTreatmentFood({ name: "Peanut Gelatin", currentStep: 1, daysInStep: 6, steps: [{ dose: 5, unit: "ml", days: 3 }, { dose: 10, unit: "ml", days: 7 }] }),
      ],
      maintenanceFoods: [],
    })
    const result = finalizeDayRamp(schedule, { "evening-Peanut Gelatin": true }, ramp, "2026-08-15T19:00:00.000Z")
    expect(result.justFinishedTreatment).toBe(true)
    expect(result.finishedEntry).not.toBeNull()
    expect(result.finishedEntry?.startedAt).toBe("2026-08-01T00:00:00.000Z")
  })
})

describe("calculateBufferFromProgress — fliesToAppointments", () => {
  it("subtracts one additional day from a positive buffer when the flag is true", () => {
    // totalTreatmentWeeks === slowestWeek and slowestCompletedDays === 6 means
    // the slowest food is already on day 7 of the final week — remainingDays is 0,
    // so finalDay7Date is today, isolating the flag's effect on the result.
    const appointmentDateStr = addDays(todayDateString(), 11)
    const withoutFlag = calculateBufferFromProgress(appointmentDateStr, 4, 4, 6, false)
    const withFlag = calculateBufferFromProgress(appointmentDateStr, 4, 4, 6, true)
    expect(withoutFlag).toEqual({ kind: "days", count: 10 })
    expect(withFlag).toEqual({ kind: "days", count: 9 })
  })

  it("makes an already-behind family show one day more behind when the flag is true", () => {
    // remainingDays = (4-4)*7 + (6-3) = 3, so finalDay7Date is 3 days from today.
    const appointmentDateStr = addDays(todayDateString(), 2)
    const withoutFlag = calculateBufferFromProgress(appointmentDateStr, 4, 4, 3, false)
    const withFlag = calculateBufferFromProgress(appointmentDateStr, 4, 4, 3, true)
    expect(withoutFlag).toEqual({ kind: "behind", count: 2 })
    expect(withFlag).toEqual({ kind: "behind", count: 3 })
  })

  it("does not affect the hidden case (no appointment date)", () => {
    expect(calculateBufferFromProgress(null, 4, 4, 6, true)).toEqual({ kind: "hidden" })
  })

  it("does not affect the past case (appointment date already elapsed)", () => {
    const pastDate = addDays(todayDateString(), -5)
    expect(calculateBufferFromProgress(pastDate, 4, 4, 6, true)).toEqual({ kind: "past" })
  })
})

describe("advanceFoodProgress", () => {
  it("increments completedDays and day together mid-week", () => {
    const fp = makeFoodProgress({ week: 2, day: 3, completedDays: 2 })
    const result = advanceFoodProgress(fp, "2026-09-01T00:00:00.000Z")
    expect(result).toEqual({ ...fp, day: 4, completedDays: 3, lastCompletedAt: "2026-09-01T00:00:00.000Z" })
  })

  it("rolls into the next week when completedDays reaches 7", () => {
    const fp = makeFoodProgress({ week: 2, day: 7, completedDays: 6 })
    const result = advanceFoodProgress(fp, "2026-09-01T00:00:00.000Z")
    expect(result).toEqual({ ...fp, week: 3, day: 1, completedDays: 0, lastCompletedAt: "2026-09-01T00:00:00.000Z" })
  })
})

const classifierSchedule: ParsedSchedule = {
  maintenanceFoods: [{ name: "Denatured Donkey Milk", dose: 60, unit: "ml", capped: false, prepNote: "" }],
  weeklyFoods: [],
  treatmentFoods: [{ name: "Peanut Gelatin", weeks: [{ week: 1, dose: 10, unit: "ml", isFinal: false }] }],
  medications: [
    { name: "Zyrtec", dose: "5", unit: "ml", frequency: "once daily" },
    { name: "Flovent", dose: "2", unit: "puffs", frequency: "twice daily" },
  ],
}

function makeDoseLogDay(overrides: Partial<DoseLogDay> = {}): DoseLogDay {
  const completedAt = overrides.completedAt ?? "2026-09-01T12:00:00.000Z"
  return {
    id: "day-1",
    week: 1,
    day: 3,
    completedAt,
    // Derived from completedAt (not a fixed literal) so the fixture stays
    // self-consistent with recomputeFoodProgressFromHistory's doseDate-based
    // anchor gate regardless of the host machine's local timezone — see
    // isSyntheticGapTimestamp tests below for cases that deliberately set
    // doseDate and completedAt to diverge.
    doseDate: formatDateOnly(new Date(completedAt)),
    rampFinalized: true,
    checkedFoods: {},
    scheduleSnapshot: classifierSchedule,
    morningSkipped: false,
    eveningSkipped: false,
    ...overrides,
  }
}

describe("classifyDoseLogDay", () => {
  it("is 'complete' when every maintenance food, treatment food, and medication is checked", () => {
    const entry = makeDoseLogDay({
      checkedFoods: {
        "evening-Peanut Gelatin": true,
        "morning-Denatured Donkey Milk": true,
        "morning-med-Zyrtec": true,
        "morning-med-Flovent": true,
        "evening-med-Flovent": true,
      },
    })
    expect(classifyDoseLogDay(entry, classifierSchedule)).toBe("complete")
  })

  it("is 'treatment-complete' when all treatment foods are checked but a medication is missed", () => {
    const entry = makeDoseLogDay({
      checkedFoods: {
        "evening-Peanut Gelatin": true,
        "morning-Denatured Donkey Milk": true,
        "morning-med-Zyrtec": true,
        // evening-med-Flovent and morning-med-Flovent both missing
      },
    })
    expect(classifyDoseLogDay(entry, classifierSchedule)).toBe("treatment-complete")
  })

  it("is 'treatment-partial' when at least one but not all treatment foods are checked", () => {
    const twoFoodSchedule: ParsedSchedule = {
      ...classifierSchedule,
      treatmentFoods: [
        { name: "Peanut Gelatin", weeks: [{ week: 1, dose: 10, unit: "ml", isFinal: false }] },
        { name: "Cashew", weeks: [{ week: 1, dose: 5, unit: "ml", isFinal: false }] },
      ],
    }
    const entry = makeDoseLogDay({
      scheduleSnapshot: twoFoodSchedule,
      checkedFoods: { "evening-Peanut Gelatin": true },
    })
    expect(classifyDoseLogDay(entry, twoFoodSchedule)).toBe("treatment-partial")
  })

  it("is 'treatment-missed' when zero treatment foods are checked", () => {
    const entry = makeDoseLogDay({ checkedFoods: {} })
    expect(classifyDoseLogDay(entry, classifierSchedule)).toBe("treatment-missed")
  })

  it("is 'none-scheduled' when the day's schedule snapshot has zero treatment foods", () => {
    const noTreatmentSchedule: ParsedSchedule = { ...classifierSchedule, treatmentFoods: [] }
    const entry = makeDoseLogDay({ scheduleSnapshot: noTreatmentSchedule })
    expect(classifyDoseLogDay(entry, noTreatmentSchedule)).toBe("none-scheduled")
  })

  it("falls back to the passed-in schedule when scheduleSnapshot is null", () => {
    const entry = makeDoseLogDay({
      scheduleSnapshot: null,
      checkedFoods: {
        "evening-Peanut Gelatin": true,
        "morning-Denatured Donkey Milk": true,
        "morning-med-Zyrtec": true,
        "morning-med-Flovent": true,
        "evening-med-Flovent": true,
      },
    })
    expect(classifyDoseLogDay(entry, classifierSchedule)).toBe("complete")
  })
})

const replaySchedule: ParsedSchedule = {
  maintenanceFoods: [],
  weeklyFoods: [],
  treatmentFoods: [
    { name: "Walnut", weeks: [{ week: 1, dose: 30, unit: "mg", isFinal: false }, { week: 2, dose: 60, unit: "mg", isFinal: false }] },
    { name: "Peanut", weeks: [{ week: 1, dose: 64, unit: "mg", isFinal: false }] },
  ],
}

describe("isSyntheticGapTimestamp", () => {
  it("is true for the exact noon-UTC synthetic stamp ensure_dose_log_day writes", () => {
    expect(isSyntheticGapTimestamp({ doseDate: "2026-09-12", completedAt: "2026-09-12T12:00:00.000Z" })).toBe(true)
  })

  it("is true for the same instant rendered with a different ISO offset (Postgres vs JS format mismatch)", () => {
    expect(isSyntheticGapTimestamp({ doseDate: "2026-09-12", completedAt: "2026-09-12T12:00:00+00:00" })).toBe(true)
  })

  it("is false for a genuine same-day tap timestamp", () => {
    expect(isSyntheticGapTimestamp({ doseDate: "2026-09-12", completedAt: "2026-09-12T09:15:00.000Z" })).toBe(false)
  })
})

describe("recomputeFoodProgressFromHistory", () => {
  it("replays a food checked every day from its anchor, rolling over at week 7", () => {
    const currentProgress = new Map([
      ["Walnut", makeFoodProgress({ foodName: "Walnut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ])
    const days = Array.from({ length: 8 }, (_, i) =>
      makeDoseLogDay({
        id: `d${i}`,
        completedAt: `2026-09-0${i + 1}T19:00:00.000Z`,
        checkedFoods: { "evening-Walnut": true },
      })
    )
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Walnut")).toEqual({
      foodName: "Walnut", week: 2, day: 2, completedDays: 1,
      lastCompletedAt: "2026-09-08T19:00:00.000Z",
      anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z",
    })
  })

  it("a food never checked stays exactly at its anchor, not Week 1 Day 1", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({ foodName: "Peanut", week: 2, day: 3, completedDays: 2, anchorWeek: 2, anchorDay: 3, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ])
    const days = [makeDoseLogDay({ completedAt: "2026-09-02T19:00:00.000Z", checkedFoods: {} })]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 2, day: 3, completedDays: 2, lastCompletedAt: null,
      anchorWeek: 2, anchorDay: 3, anchorAt: "2026-09-01T00:00:00.000Z",
    })
  })

  it("reproduces the actual production regression: a food anchored ahead of Week 1 Day 1 is never rewound", () => {
    // Peanut/Walnut's real scenario: seeded at Week 1 Day 3, never checked since.
    // Note: only anchorWeek/anchorDay seed the replay — week/day/completedDays
    // on the input are NOT read by this function (the replay reconstructs them
    // from scratch), so they're left at makeFoodProgress's defaults here rather
    // than set to a value that would be misleading to a reader.
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({ foodName: "Peanut", anchorWeek: 1, anchorDay: 3, anchorAt: "2026-09-02T00:00:00.000Z" })],
      ["Walnut", makeFoodProgress({ foodName: "Walnut", anchorWeek: 1, anchorDay: 3, anchorAt: "2026-09-02T00:00:00.000Z" })],
    ])
    const days = [
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-03T19:00:00.000Z", checkedFoods: { "evening-Walnut": true } }),
      makeDoseLogDay({ id: "d2", completedAt: "2026-09-04T19:00:00.000Z", checkedFoods: {} }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")?.week).toBe(1)
    expect(result.get("Peanut")?.day).toBe(3)
    expect(result.get("Walnut")?.week).toBe(1)
    expect(result.get("Walnut")?.day).toBe(4)
  })

  it("skips unchecked/absent days for that food while still advancing a different food checked the same days", () => {
    const currentProgress = new Map([
      ["Walnut", makeFoodProgress({ foodName: "Walnut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
      ["Peanut", makeFoodProgress({ foodName: "Peanut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ])
    const days = [
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-01T19:00:00.000Z", checkedFoods: { "evening-Walnut": true } }),
      makeDoseLogDay({ id: "d2", completedAt: "2026-09-02T19:00:00.000Z", checkedFoods: {} }),
      makeDoseLogDay({ id: "d3", completedAt: "2026-09-03T19:00:00.000Z", checkedFoods: { "evening-Walnut": true } }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Walnut")).toEqual({
      foodName: "Walnut", week: 1, day: 3, completedDays: 2,
      lastCompletedAt: "2026-09-03T19:00:00.000Z",
      anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z",
    })
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 1, completedDays: 0, lastCompletedAt: null,
      anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z",
    })
  })

  it("is order-independent of the input array — sorts by completedAt before replaying", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({ foodName: "Peanut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ])
    const days = [
      makeDoseLogDay({ id: "d2", completedAt: "2026-09-02T19:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-01T19:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 3, completedDays: 2,
      lastCompletedAt: "2026-09-02T19:00:00.000Z",
      anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z",
    })
  })

  it("ignores dose_log entries dated before the food's anchor date", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({ foodName: "Peanut", week: 2, day: 1, completedDays: 0, anchorWeek: 2, anchorDay: 1, anchorAt: "2026-09-05T00:00:00.000Z" })],
    ])
    const days = [
      // Before the anchor — a leftover/phantom-window entry, must not count.
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-01T19:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
      // On/after the anchor — must count.
      makeDoseLogDay({ id: "d2", completedAt: "2026-09-05T19:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 2, day: 2, completedDays: 1,
      lastCompletedAt: "2026-09-05T19:00:00.000Z",
      anchorWeek: 2, anchorDay: 1, anchorAt: "2026-09-05T00:00:00.000Z",
    })
  })

  it("composes correctly when a non-Day-1 anchor crosses a week boundary", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({ foodName: "Peanut", anchorWeek: 1, anchorDay: 3, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ])
    const days = Array.from({ length: 5 }, (_, i) =>
      makeDoseLogDay({
        id: `d${i}`,
        completedAt: `2026-09-0${i + 1}T19:00:00.000Z`,
        checkedFoods: { "evening-Peanut": true },
      })
    )
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 2, day: 1, completedDays: 0,
      lastCompletedAt: "2026-09-05T19:00:00.000Z",
      anchorWeek: 1, anchorDay: 3, anchorAt: "2026-09-01T00:00:00.000Z",
    })
  })

  it("excluded (ramp-controlled) foods pass through currentProgress unchanged, anchor included", () => {
    const currentProgress = new Map([
      ["Walnut", makeFoodProgress({ foodName: "Walnut", week: 3, day: 5, completedDays: 4, lastCompletedAt: "2026-08-20T00:00:00.000Z", anchorWeek: 1, anchorDay: 1, anchorAt: "2026-08-01T00:00:00.000Z" })],
    ])
    const days = [makeDoseLogDay({ completedAt: "2026-09-01T19:00:00.000Z", checkedFoods: { "evening-Walnut": true, "evening-Peanut": true } })]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set(["Walnut"]))
    expect(result.get("Walnut")).toEqual(currentProgress.get("Walnut"))
  })

  it("a food with no currentProgress entry falls back to Week 1 Day 1, anchored at the earliest dose_log date", () => {
    const days = [makeDoseLogDay({ completedAt: "2026-09-03T19:00:00.000Z", checkedFoods: { "evening-Peanut": true } })]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, new Map(), new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 2, completedDays: 1,
      lastCompletedAt: "2026-09-03T19:00:00.000Z",
      anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-03T19:00:00.000Z",
    })
  })

  it("ignores a same-day dose_log entry created before the anchor was declared (I2 same-day ordering fix)", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({
        foodName: "Peanut", week: 1, day: 6, completedDays: 5,
        anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-05T18:00:00.000Z",
      })],
    ])
    const days = [
      // Checked earlier the same day, BEFORE the anchor was declared (e.g. a
      // Settings correction made later that day) — already reflected in the
      // corrected position, must not be replayed again.
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-05T09:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 6, completedDays: 5, lastCompletedAt: null,
      anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-05T18:00:00.000Z",
    })
  })

  it("counts a same-day dose_log entry created after the anchor was declared (I2 same-day ordering fix)", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({
        foodName: "Peanut", week: 1, day: 6, completedDays: 5,
        anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-05T09:00:00.000Z",
      })],
    ])
    const days = [
      makeDoseLogDay({ id: "d1", completedAt: "2026-09-05T18:00:00.000Z", checkedFoods: { "evening-Peanut": true } }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 7, completedDays: 6,
      lastCompletedAt: "2026-09-05T18:00:00.000Z",
      anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-05T09:00:00.000Z",
    })
  })

  it("counts a gap-filled day on the anchor's own date once trailing-edited (I-A fix)", () => {
    // Gap-filled by ensure_dose_log_day (synthetic noon-UTC stamp), later
    // trailing-edited via DayEditor — which never touches completed_at. Must
    // still count once the anchor lands on this same calendar day.
    //
    // anchorAt is built from local Date components (not a fixed UTC literal)
    // so it resolves to Sep 12 on every host timezone the suite might run
    // under — a fixed "...T18:00:00.000Z" resolves to Sep 13 at UTC+6 and
    // beyond, which would make anchorDate diverge from the row's doseDate
    // and silently flip this test's outcome depending on machine geography.
    const anchorAt = new Date(2026, 8, 12, 18, 0, 0).toISOString()
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({
        foodName: "Peanut", week: 1, day: 6, completedDays: 5,
        anchorWeek: 1, anchorDay: 6, anchorAt,
      })],
    ])
    const days = [
      makeDoseLogDay({
        id: "d1", doseDate: "2026-09-12", completedAt: "2026-09-12T12:00:00.000Z",
        checkedFoods: { "evening-Peanut": true },
      }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 7, completedDays: 6,
      lastCompletedAt: "2026-09-12T12:00:00.000Z",
      anchorWeek: 1, anchorDay: 6, anchorAt,
    })
  })

  it("counts a gap-filled, trailing-edited day clearly after the anchor's date (baseline)", () => {
    const currentProgress = new Map([
      ["Peanut", makeFoodProgress({
        foodName: "Peanut", week: 1, day: 6, completedDays: 5,
        anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-01T18:00:00.000Z",
      })],
    ])
    const days = [
      makeDoseLogDay({
        id: "d1", doseDate: "2026-09-12", completedAt: "2026-09-12T12:00:00.000Z",
        checkedFoods: { "evening-Peanut": true },
      }),
    ]
    const result = recomputeFoodProgressFromHistory(replaySchedule, days, currentProgress, new Set())
    expect(result.get("Peanut")).toEqual({
      foodName: "Peanut", week: 1, day: 7, completedDays: 6,
      lastCompletedAt: "2026-09-12T12:00:00.000Z",
      anchorWeek: 1, anchorDay: 6, anchorAt: "2026-09-01T18:00:00.000Z",
    })
  })
})

describe("resolveDayView", () => {
  const sched: ParsedSchedule = {
    visitNumber: "1", appointmentDate: "2026-10-01", followUpWeeks: 4,
    maintenanceFoods: [{ name: "Chestnut", dose: 1, unit: "g", capped: false, prepNote: "" }],
    weeklyFoods: [],
    treatmentFoods: [{ name: "Peanut", weeks: [{ week: 1, dose: 1, unit: "g", isFinal: true }] }],
    recommendedFoods: [], medications: [],
  } as unknown as ParsedSchedule

  function row(doseDate: string, week: number, day: number, checked: Record<string, boolean>): DoseLogDay {
    return {
      id: doseDate, week, day, completedAt: doseDate + "T12:00:00.000Z", doseDate,
      rampFinalized: true, checkedFoods: checked, scheduleSnapshot: null,
      morningSkipped: false, eveningSkipped: false,
    }
  }

  // Regression — mirrors real production rows (Tester account, 2026-09-18..21):
  // 09-19 (skipped, nothing checked) and 09-21 (today) share position 1-2.
  const pastDays = new Map([
    ["2026-09-18", row("2026-09-18", 1, 1, { "morning-Chestnut": true, "evening-Peanut": true })],
    ["2026-09-19", row("2026-09-19", 1, 2, {})],
    ["2026-09-20", row("2026-09-20", 1, 3, { "morning-Chestnut": true })],
  ])
  const today = "2026-09-21"
  const anchor = { week: 1, day: 2 }

  it("offset 0 is today at the treatment anchor", () => {
    expect(resolveDayView(0, today, anchor, pastDays, sched))
      .toEqual({ kind: "today", date: "2026-09-21", week: 1, day: 2 })
  })

  it("a past offset resolves by calendar date, not position", () => {
    const v = resolveDayView(-2, today, anchor, pastDays, sched)
    expect(v.kind).toBe("past")
    if (v.kind !== "past") return
    expect(v.date).toBe("2026-09-19")
    expect(v.entry?.checkedFoods).toEqual({})
    expect(v.status).toBe("treatment-missed")
  })

  it("the day before a skipped day shows its own checks", () => {
    const v = resolveDayView(-3, today, anchor, pastDays, sched)
    if (v.kind !== "past") throw new Error("expected past")
    expect(v.date).toBe("2026-09-18")
    expect(v.entry?.checkedFoods["evening-Peanut"]).toBe(true)
    expect(v.status).not.toBe("treatment-missed")
  })

  it("a past date with no row returns a null entry and null status", () => {
    const v = resolveDayView(-5, today, anchor, pastDays, sched)
    expect(v).toEqual({ kind: "past", date: "2026-09-16", entry: null, status: null })
  })

  it("offset +1 is the upcoming preview at anchor + 1, including week rollover", () => {
    expect(resolveDayView(1, today, anchor, pastDays, sched)).toEqual({ kind: "upcoming", week: 1, day: 3 })
    expect(resolveDayView(1, today, { week: 2, day: 7 }, pastDays, sched)).toEqual({ kind: "upcoming", week: 3, day: 1 })
  })
})

describe("dayNavBounds", () => {
  it("allows back to 10 days, then disables", () => {
    expect(dayNavBounds(-9, "2026-09-24", "2026-01-01").leftDisabled).toBe(false)
    expect(dayNavBounds(-10, "2026-09-24", "2026-01-01").leftDisabled).toBe(true)
  })

  it("never goes before cycle_start_date", () => {
    expect(dayNavBounds(0, "2026-09-24", "2026-09-24").leftDisabled).toBe(true)
    expect(dayNavBounds(0, "2026-09-24", "2026-09-23").leftDisabled).toBe(false)
    expect(dayNavBounds(-1, "2026-09-24", "2026-09-23").leftDisabled).toBe(true)
  })

  it("forward is allowed up to the single upcoming preview", () => {
    expect(dayNavBounds(-3, "2026-09-24", "2026-09-01").rightDisabled).toBe(false)
    expect(dayNavBounds(0, "2026-09-24", "2026-09-01").rightDisabled).toBe(false)
    expect(dayNavBounds(1, "2026-09-24", "2026-09-01").rightDisabled).toBe(true)
  })

  it("the upcoming preview can always go back to today", () => {
    expect(dayNavBounds(1, "2026-09-24", "2026-09-24").leftDisabled).toBe(false)
  })
})

// --- Weekly maintenance foods -------------------------------------------

// Real (non-synthetic) row: completedAt is not noon UTC of its doseDate.
function wkRow(date: string, week: number, checked: Record<string, boolean> = {}, synthetic = false): DoseLogDay {
  return makeDoseLogDay({
    id: date,
    doseDate: date,
    week,
    day: 1,
    completedAt: synthetic ? `${date}T12:00:00.000Z` : `${date}T15:00:00.000Z`,
    checkedFoods: checked,
  })
}

const dates = (rows: DoseLogDay[]) => rows.map(r => r.doseDate)

const weeklyFoods: WeeklyFood[] = [
  { name: "Sesame", dose: 1, unit: "tsp", prepNote: null },
  { name: "Flax", dose: 1, unit: "tsp", prepNote: null },
  { name: "Hemp", dose: 1, unit: "tsp", prepNote: null },
]

describe("getWeekWindow", () => {
  const cycleStart = "2026-09-01"

  it("returns every row of a single week", () => {
    const rows = ["2026-09-01", "2026-09-02", "2026-09-03"].map(d => wkRow(d, 1))
    expect(dates(getWeekWindow(rows, "2026-09-02", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"])
  })

  it("stops at the previous week going backward", () => {
    const rows = [wkRow("2026-09-07", 1), wkRow("2026-09-08", 2), wkRow("2026-09-09", 2)]
    expect(dates(getWeekWindow(rows, "2026-09-09", 2, cycleStart))).toEqual(["2026-09-08", "2026-09-09"])
  })

  it("stops at the next week going forward (past day in a past week)", () => {
    const rows = [wkRow("2026-09-06", 1), wkRow("2026-09-07", 1), wkRow("2026-09-08", 2)]
    expect(dates(getWeekWindow(rows, "2026-09-06", 1, cycleStart))).toEqual(["2026-09-06", "2026-09-07"])
  })

  it("stretches across a frozen week longer than 10 days", () => {
    const rows = Array.from({ length: 12 }, (_, i) => wkRow(`2026-09-${String(i + 1).padStart(2, "0")}`, 2))
    expect(getWeekWindow(rows, "2026-09-12", 2, cycleStart)).toHaveLength(12)
  })

  it("ignores calendar gaps between rows", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-04", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-04", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-04"])
  })

  it("excludes rows from before the current cycle", () => {
    const rows = [wkRow("2026-08-31", 1), wkRow("2026-09-01", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(["2026-09-01"])
  })

  it("keeps an archived target inside its own (prior) cycle", () => {
    const rows = [wkRow("2026-08-30", 1), wkRow("2026-08-31", 1), wkRow("2026-09-01", 1)]
    expect(dates(getWeekWindow(rows, "2026-08-31", 1, cycleStart))).toEqual(["2026-08-30", "2026-08-31"])
  })

  it("anchors where the target would sort when it has no row yet (Today before first tap)", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-03", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })

  it("does not let a synthetic gap-fill row with a wrong week split the week", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 2, {}, true),
      wkRow("2026-09-03", 1),
    ]
    expect(dates(getWeekWindow(rows, "2026-09-03", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-03"])
  })

  it("skips over an ignored synthetic row in the middle of a week, in both walk directions", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 1),
      wkRow("2026-09-03", 2, {}, true), // ignored: synthetic, no gives, wrong week
      wkRow("2026-09-04", 1),
      wkRow("2026-09-05", 1, { "morning-weekly-Flax": true }),
      wkRow("2026-09-06", 2),
    ]
    const expected = ["2026-09-01", "2026-09-02", "2026-09-04", "2026-09-05"]
    // Backward walk from after the ignored row reaches the Day-1 give.
    expect(dates(getWeekWindow(rows, "2026-09-05", 1, cycleStart))).toEqual(expected)
    // Forward walk from before the ignored row reaches the later give.
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(expected)
    // Gives on both sides of the ignored row are counted together.
    const status = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-02", 1, cycleStart), weeklyFoods)
    expect(status.givenDates.get("Sesame")).toEqual(["2026-09-01"])
    expect(status.givenDates.get("Flax")).toEqual(["2026-09-05"])
  })

  it("keeps a synthetic row that has weekly gives, using its recorded week", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1, { "morning-weekly-Flax": true }, true)]
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })

  it("always keeps the target row even if it is synthetic with no gives", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1, {}, true)]
    expect(dates(getWeekWindow(rows, "2026-09-02", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })
})

describe("getWeeklyFoodStatus", () => {
  it("is all-given when foods are split across days", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-03", 1, { "morning-weekly-Flax": true }),
      wkRow("2026-09-04", 1, { "morning-weekly-Hemp": true }),
    ]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.allGiven).toBe(true)
    expect(s.givenCount).toBe(3)
    expect(s.total).toBe(3)
    expect(s.givenDates.get("Flax")).toEqual(["2026-09-03"])
  })

  it("stays given when unchecked on one day but given on another", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 1, { "morning-weekly-Sesame": false }),
    ]
    expect(getWeeklyFoodStatus(rows, weeklyFoods).givenDates.get("Sesame")).toEqual(["2026-09-01"])
  })

  it("is not given when the sole give is unchecked", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Sesame": false })]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.givenDates.get("Sesame")).toEqual([])
    expect(s.allGiven).toBe(false)
  })

  it("is not all-given (and total 0) for an empty weekly list", () => {
    const s = getWeeklyFoodStatus([wkRow("2026-09-01", 1)], [])
    expect(s.total).toBe(0)
    expect(s.allGiven).toBe(false)
  })

  it("ignores keys for foods no longer in the schedule and counts newly added foods as not given", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Removed": true, "morning-weekly-Sesame": true, "morning-weekly-Flax": true })]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.givenDates.has("Removed")).toBe(false)
    expect(s.givenCount).toBe(2)
    expect(s.allGiven).toBe(false)
  })

  it("returns dates in ascending order", () => {
    const rows = [
      wkRow("2026-09-03", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
    ]
    expect(getWeeklyFoodStatus(rows, weeklyFoods).givenDates.get("Sesame")).toEqual(["2026-09-01", "2026-09-03"])
  })
})

describe("getWeeklyFoodCadence", () => {
  const three: WeeklyFood = { name: "Chia", dose: 0.25, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } }
  const one: WeeklyFood = { name: "Chia", dose: 0.25, unit: "tsp", prepNote: null }
  const adHoc: WeeklyFood = { ...one, cadence: { kind: "adHoc" } }
  const given = (date: string, key = "morning-weekly-Chia") => wkRow(date, 1, { [key]: true })

  it("target 1: met after one give", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], one, "2026-09-03", 3)).toEqual({ count: 1, target: 1, met: true, slack: 5 })
  })
  it("target 3: two gives is not met", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01"), given("2026-09-02")], three, "2026-09-03", 3)
    expect([c.count, c.target, c.met]).toEqual([2, 3, false])
  })
  it("counts a give from each food key prefix, by name, any case", () => {
    const rows = [given("2026-09-01"), given("2026-09-02", "morning-Chia"), given("2026-09-03", "evening-chia")]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-04", 4).count).toBe(3)
  })
  it("ignores medication keys", () => {
    const rows = [given("2026-09-01", "morning-med-Chia"), given("2026-09-02", "evening-med-Chia")]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-03", 3).count).toBe(0)
  })
  it("counts a day once when it has several keys for the food", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Chia": true, "morning-Chia": true })]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-02", 2).count).toBe(1)
  })
  it("ignores false keys", () => {
    expect(getWeeklyFoodCadence([wkRow("2026-09-01", 1, { "morning-weekly-Chia": false })], three, "2026-09-02", 2).count).toBe(0)
  })
  it("slack on day 1 with nothing given is 7 days minus 3 needed", () => {
    expect(getWeeklyFoodCadence([], three, "2026-09-01", 1).slack).toBe(4)
  })
  it("slack on day 5: 3 days left (5, 6, 7) for 3 gives is 0, not behind", () => {
    expect(getWeeklyFoodCadence([], three, "2026-09-05", 5).slack).toBe(0)
  })
  it("slack on day 5 after today's give: 2 days left for 2 gives is 0", () => {
    expect(getWeeklyFoodCadence([given("2026-09-05")], three, "2026-09-05", 5).slack).toBe(0)
  })
  it("slack on day 6 with one give is 0, not behind: 2 days left, 2 needed", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], three, "2026-09-06", 6).slack).toBe(0)
  })
  it("slack on day 7 with one give is behind", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01")], three, "2026-09-07", 7)
    expect(c.slack).toBe(-1)
    expect(weeklyBehindLabel(c)).toBe("Behind: 2 more needed, 1 day left")
  })
  it("slack on day 7 after today's give, still short", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01"), given("2026-09-07")], three, "2026-09-07", 7)
    expect(c.slack).toBe(-1)
    expect(weeklyBehindLabel(c)).toBe("Behind: 1 more needed, 0 days left")
  })
  it("no behind label at or above zero slack", () => {
    expect(weeklyBehindLabel(getWeeklyFoodCadence([], three, "2026-09-05", 5))).toBeNull()
  })
  it("ad hoc: count only, no target, never met, no slack", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], adHoc, "2026-09-07", 7)).toEqual({ count: 1, target: null, met: false, slack: null })
    expect(weeklyBehindLabel(getWeeklyFoodCadence([], adHoc, "2026-09-07", 7))).toBeNull()
  })
  it("slack is null without a target day", () => {
    expect(getWeeklyFoodCadence([], three, null, null).slack).toBeNull()
  })
})

describe("getWeeklyFoodStatus with targets", () => {
  const foods: WeeklyFood[] = [
    { name: "Chia", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } },
    { name: "Pine Nut", dose: 20, unit: "nuts", prepNote: null },
    { name: "Odd", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "adHoc" } },
  ]
  it("counts foods at target out of foods with a target", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Chia": true, "morning-weekly-Pine Nut": true, "morning-weekly-Odd": true }),
      wkRow("2026-09-02", 1, { "morning-weekly-Chia": true }),
    ]
    const s = getWeeklyFoodStatus(rows, foods, "2026-09-03", 3)
    expect([s.givenCount, s.total, s.allGiven]).toEqual([1, 2, false])
    expect(s.perFood.get("Chia")).toEqual({ count: 2, target: 3, met: false, slack: 4 })
    expect(s.perFood.get("Odd")?.target).toBeNull()
    expect(s.givenDates.get("Chia")).toEqual(["2026-09-01", "2026-09-02"])
  })
  it("is all given once every food with a target is met", () => {
    const rows = ["01", "02", "03"].map(d => wkRow(`2026-09-${d}`, 1, { "morning-weekly-Chia": true, "morning-weekly-Pine Nut": true }))
    expect(getWeeklyFoodStatus(rows, foods, "2026-09-03", 3).allGiven).toBe(true)
  })
  it("is never all given when no food has a target", () => {
    const s = getWeeklyFoodStatus([wkRow("2026-09-01", 1, { "morning-weekly-Odd": true })], [foods[2]], "2026-09-01", 1)
    expect([s.total, s.allGiven]).toEqual([0, false])
  })
})

describe("formatGivenTag", () => {
  it("lists weekdays of other days, excluding the target", () => {
    // 2026-09-06 = Sun, 2026-09-08 = Tue, 2026-09-09 = Wed
    expect(formatGivenTag(["2026-09-06", "2026-09-08", "2026-09-09"], "2026-09-09")).toBe("Given Sun, Tue")
  })

  it("returns null when the only give is the target day", () => {
    expect(formatGivenTag(["2026-09-09"], "2026-09-09")).toBeNull()
  })

  it("returns null for no gives", () => {
    expect(formatGivenTag([], null)).toBeNull()
  })
})

describe("weekly gives across a trailing-edit Save", () => {
  it("keep their week window after food progress is recomputed from full history", () => {
    const schedule: ParsedSchedule = {
      ...classifierSchedule,
      weeklyFoods,
      treatmentFoods: [{ name: "Cashew", weeks: [
        { week: 1, dose: 1, unit: "ml", isFinal: false },
        { week: 2, dose: 2, unit: "ml", isFinal: false },
      ] }],
    }
    const rows = [
      ...["01", "02", "03", "04", "05", "06", "07"].map(d => wkRow(`2026-09-${d}`, 1, { "evening-Cashew": true })),
      wkRow("2026-09-08", 2, { "evening-Cashew": true, "morning-weekly-Sesame": true }),
      wkRow("2026-09-09", 2, { "morning-weekly-Flax": true }),
    ]
    const before = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-09", 2, "2026-09-01"), weeklyFoods)
    const snapshot = JSON.stringify(rows)

    const progress = new Map([["Cashew", makeFoodProgress({ foodName: "Cashew", week: 1, day: 1, completedDays: 0, anchorAt: "2026-08-31T00:00:00.000Z" })]])
    recomputeFoodProgressFromHistory(schedule, rows, progress, new Set())

    expect(JSON.stringify(rows)).toBe(snapshot)
    const after = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-09", 2, "2026-09-01"), weeklyFoods)
    expect([...after.givenDates]).toEqual([...before.givenDates])
    expect(after.givenDates.get("Sesame")).toEqual(["2026-09-08"])
    expect(after.givenDates.get("Flax")).toEqual(["2026-09-09"])
  })
})

describe("classifyDoseLogDay — weekly foods", () => {
  const scheduleWithWeekly: ParsedSchedule = {
    ...classifierSchedule,
    weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null }],
  }
  const allDailyChecked = {
    "evening-Peanut Gelatin": true,
    "morning-Denatured Donkey Milk": true,
    "morning-med-Zyrtec": true,
    "morning-med-Flovent": true,
    "evening-med-Flovent": true,
  }

  it("is complete on Day 7 even when a weekly food is unchecked", () => {
    const entry = makeDoseLogDay({ day: 7, checkedFoods: allDailyChecked, scheduleSnapshot: scheduleWithWeekly })
    expect(classifyDoseLogDay(entry, scheduleWithWeekly)).toBe("complete")
  })

  it("is complete on a non-Day-7 day regardless of weekly keys", () => {
    const entry = makeDoseLogDay({ day: 3, checkedFoods: { ...allDailyChecked, "morning-weekly-Sesame": false }, scheduleSnapshot: scheduleWithWeekly })
    expect(classifyDoseLogDay(entry, scheduleWithWeekly)).toBe("complete")
  })
})

describe("repeat-give prompt", () => {
  // 2026-09-06 = Sun, 2026-09-08 = Tue, 2026-09-09 = Wed
  const status = (given: Record<string, string[]>) =>
    getWeeklyFoodStatus(
      Object.entries(given).flatMap(([name, ds]) => ds.map(d => wkRow(d, 1, { [`morning-weekly-${name}`]: true }))),
      weeklyFoods
    )

  it("first give of the week writes with no prompt", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({}), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("a second give prompts with the other days' weekdays", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({ Sesame: ["2026-09-06", "2026-09-08"] }), "2026-09-09"))
      .toEqual({ kind: "confirm", message: "Already given Sun, Tue. Record another?" })
  })

  it("a give only on the target day itself does not prompt", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({ Sesame: ["2026-09-09"] }), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("unchecking never prompts", () => {
    expect(weeklyFoodCheckAction("Sesame", false, status({ Sesame: ["2026-09-06"] }), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("writes without a prompt when the week failed to load", () => {
    expect(weeklyFoodCheckAction("Sesame", true, null, "2026-09-09")).toEqual({ kind: "write" })
  })

  it("group with none given records every member", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({}), "2026-09-09"))
      .toEqual({ kind: "write", keys: ["morning-weekly-Sesame", "morning-weekly-Flax"], value: true })
  })

  it("group with some members given records only the others", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({ Sesame: ["2026-09-06"] }), "2026-09-09"))
      .toEqual({ kind: "write", keys: ["morning-weekly-Flax"], value: true })
  })

  it("group with nothing left to record and a member checked today removes today's gives", () => {
    const today = { "morning-weekly-Flax": true }
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], today, status({ Sesame: ["2026-09-06"], Flax: ["2026-09-09"] }), "2026-09-09"))
      .toEqual({ kind: "write", keys: ["morning-weekly-Flax"], value: false })
  })

  it("group with every member at target elsewhere and none today confirms with the weekday union", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({ Sesame: ["2026-09-08", "2026-09-06"], Flax: ["2026-09-08"] }), "2026-09-09"))
      .toEqual({ kind: "confirm", keys: ["morning-weekly-Sesame", "morning-weekly-Flax"], message: "Already given Sun, Tue. Record another?" })
  })

  describe("with targets", () => {
    const foods: WeeklyFood[] = [
      { name: "Chia", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } },
      { name: "Pine Nut", dose: 20, unit: "nuts", prepNote: null },
      { name: "Odd", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "adHoc" } },
    ]
    const st = (given: Record<string, string[]>) =>
      getWeeklyFoodStatus(
        Object.entries(given).flatMap(([name, ds]) => ds.map(d => wkRow(d, 1, { [`morning-weekly-${name}`]: true }))),
        foods
      )
    it("target 3: second and third gives write silently", () => {
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06"] }), "2026-09-09")).toEqual({ kind: "write" })
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06", "2026-09-07"] }), "2026-09-09")).toEqual({ kind: "write" })
    })
    it("target 3: the fourth give confirms", () => {
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06", "2026-09-07", "2026-09-08"] }), "2026-09-09"))
        .toEqual({ kind: "confirm", message: "Already given Sun, Mon, Tue. Record another?" })
    })
    it("ad hoc never confirms", () => {
      expect(weeklyFoodCheckAction("Odd", true, st({ Odd: ["2026-09-06", "2026-09-07"] }), "2026-09-09")).toEqual({ kind: "write" })
    })
    it("group: a member below target is recorded silently", () => {
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], {}, st({ Chia: ["2026-09-06"], "Pine Nut": ["2026-09-06"] }), "2026-09-09"))
        .toEqual({ kind: "write", keys: ["morning-weekly-Chia"], value: true })
    })
    it("group: an ad hoc member counts as below target (decision 10)", () => {
      expect(weeklyGroupCheckKeys(["Odd", "Pine Nut"], {}, st({ Odd: ["2026-09-06"], "Pine Nut": ["2026-09-06"] }), "2026-09-09"))
        .toEqual({ kind: "write", keys: ["morning-weekly-Odd"], value: true })
    })
    it("group: every member at target confirms", () => {
      const s = st({ Chia: ["2026-09-06", "2026-09-07", "2026-09-08"], "Pine Nut": ["2026-09-06"] })
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], {}, s, "2026-09-09"))
        .toEqual({ kind: "confirm", keys: ["morning-weekly-Chia", "morning-weekly-Pine Nut"], message: "Already given Sun, Mon, Tue. Record another?" })
    })
  })

  it("group records every unchecked member when the week failed to load", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], { "morning-weekly-Sesame": true }, null, "2026-09-09"))
      .toEqual({ kind: "write", keys: ["morning-weekly-Flax"], value: true })
  })
})

// Project Owner hard requirements (2026-11-03): only treatment-food keys
// (evening-<food>) advance position or change buffer. Daily maintenance
// (morning-<food>), weekly (morning-weekly-<food>) and med keys never do.
describe("advancement and buffer key only on treatment foods", () => {
  const sched: ParsedSchedule = {
    ...replaySchedule,
    maintenanceFoods: [{ name: "Milk", dose: 1, unit: "ml", capped: false, prepNote: null }],
    weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null }],
    medications: [{ name: "Cetirizine", dose: "5 mg", frequency: "1x daily" }] as ParsedSchedule["medications"],
  }
  const start = () => new Map([
    ["Walnut", makeFoodProgress({ foodName: "Walnut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
    ["Peanut", makeFoodProgress({ foodName: "Peanut", week: 1, day: 1, completedDays: 0, anchorWeek: 1, anchorDay: 1, anchorAt: "2026-09-01T00:00:00.000Z" })],
  ])
  const day = (checkedFoods: Record<string, boolean>) =>
    makeDoseLogDay({ id: "d1", completedAt: "2026-09-01T19:00:00.000Z", checkedFoods })
  const nonTreatment = { "morning-weekly-Sesame": true, "morning-Milk": true, "morning-med-Cetirizine": true }
  // Mirrors DailyView: slowest week from the global (minimum) position,
  // completed days from the food at that minimum.
  const buffer = (progress: Map<string, FoodProgress>) => {
    const slowest = [...progress.values()].reduce((a, b) =>
      (b.week - 1) * 7 + (b.day - 1) < (a.week - 1) * 7 + (a.day - 1) ? b : a)
    return calculateBufferFromProgress(addDays(todayDateString(), 60), 2, getGlobalPosition(progress).week, slowest.completedDays, false)
  }

  it("a weekly-key-only day advances no food and leaves position and buffer unchanged", () => {
    const before = recomputeFoodProgressFromHistory(sched, [], start(), new Set())
    const after = recomputeFoodProgressFromHistory(sched, [day({ "morning-weekly-Sesame": true })], start(), new Set())
    expect(after.get("Walnut")?.completedDays).toBe(0)
    expect(after.get("Peanut")?.completedDays).toBe(0)
    expect(getGlobalPosition(after)).toEqual({ week: 1, day: 1 })
    expect(buffer(after)).toEqual(buffer(before))
  })

  it("a day with weekly, daily maintenance and med keys but no treatment food does not advance", () => {
    const after = recomputeFoodProgressFromHistory(sched, [day(nonTreatment)], start(), new Set())
    expect(getGlobalPosition(after)).toEqual({ week: 1, day: 1 })
    expect([...after.values()].every(fp => fp.completedDays === 0)).toBe(true)
  })

  it("a partial-treatment day with a weekly key does not advance position; buffer follows the most-behind food", () => {
    const partial = recomputeFoodProgressFromHistory(sched, [day({ ...nonTreatment, "evening-Walnut": true })], start(), new Set())
    expect(partial.get("Walnut")?.day).toBe(2) // the given food moves on its own
    expect(partial.get("Peanut")?.day).toBe(1) // the missed food does not
    expect(getGlobalPosition(partial)).toEqual({ week: 1, day: 1 })
    // Same buffer as a day with nothing given at all: the weekly, maintenance
    // and med keys add nothing and the given food does not count.
    const nothing = recomputeFoodProgressFromHistory(sched, [day({})], start(), new Set())
    expect(buffer(partial)).toEqual(buffer(nothing))
    // A day with every treatment food given moves the buffer by one.
    const full = recomputeFoodProgressFromHistory(sched, [day({ "evening-Walnut": true, "evening-Peanut": true })], start(), new Set())
    expect(getGlobalPosition(full)).toEqual({ week: 1, day: 2 })
    const b = (r: ReturnType<typeof buffer>) => (r.kind === "days" ? r.count : r.kind === "behind" ? -r.count : NaN)
    expect(b(buffer(full))).toBe(b(buffer(partial)) + 1)
  })

  it("the ramp day counter ignores weekly-only days; every other key still counts (L3)", () => {
    expect(countsTowardRampDay({ "morning-weekly-Sesame": true })).toBe(false)
    expect(countsTowardRampDay({ "morning-weekly-Sesame": true, "morning-weekly-Flax": false })).toBe(false)
    expect(countsTowardRampDay({ "morning-Milk": true })).toBe(true)
    expect(countsTowardRampDay({ "morning-med-Cetirizine": true })).toBe(true)
    expect(countsTowardRampDay({ "evening-Walnut": true })).toBe(true)
    expect(countsTowardRampDay({})).toBe(false)
    expect(countsTowardRampDay({ "evening-Walnut": false })).toBe(false)
  })

  it("a 3 / week food that is behind does not stop a fully given treatment day from advancing", () => {
    const three = { ...sched, weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } }] }
    const c = getWeeklyFoodCadence([], three.weeklyFoods[0], "2026-09-07", 7)
    expect(c.slack).toBeLessThan(0)
    const after = recomputeFoodProgressFromHistory(three, [day({ "evening-Walnut": true, "evening-Peanut": true })], start(), new Set())
    expect(getGlobalPosition(after)).toEqual({ week: 1, day: 2 })
  })

  it("a cadence on a weekly food changes neither position nor buffer", () => {
    const three = { ...sched, weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } }] }
    const rows = [day({ ...nonTreatment, "evening-Walnut": true, "evening-Peanut": true })]
    const plain = recomputeFoodProgressFromHistory(sched, rows, start(), new Set())
    const withCadence = recomputeFoodProgressFromHistory(three, rows, start(), new Set())
    expect(getGlobalPosition(withCadence)).toEqual(getGlobalPosition(plain))
    expect(buffer(withCadence)).toEqual(buffer(plain))
  })

  it("the reaction-ramp step logic ignores weekly, maintenance-food and med keys for treatment foods (Reviewer L3)", () => {
    const ramp = makeRamp({ rampDay: 4, treatmentFoods: [makeTreatmentFood({ name: "Walnut", daysInStep: 1 })] })
    const result = finalizeDayRamp(sched, nonTreatment, ramp, "2026-09-01T00:00:00.000Z")
    expect(result.updatedRamp?.treatmentFoods[0]).toEqual(expect.objectContaining({ currentStep: 0, daysInStep: 1 }))
    // The ramp's day counter still increments once the caller lets the day through.
    expect(result.updatedRamp?.rampDay).toBe(5)
  })
})
