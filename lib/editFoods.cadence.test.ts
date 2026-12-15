import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { setWeeklyTarget, weeklyTarget } from "./cadence"
import { ParsedSchedule, WeeklyFood } from "./types"

// Edit Foods shows "Up to N" and "Days 1, 4" foods with a blank Times-per-week field
// (accepted). These tests pin that an untouched food keeps its stored cadence through
// a save, and that clearing a field changes local state only; persistence is Save's job.

const upTo: WeeklyFood = { name: "Peanut", dose: 1, unit: "g", prepNote: null, cadence: { kind: "maxPerWeek", count: 2 }, cadenceText: "Up to 2 / week" }
const days: WeeklyFood = { name: "Egg", dose: 1, unit: "g", prepNote: null, cadence: { kind: "cycleDays", days: [1, 4] }, cadenceText: "Days 1, 4" }
const three: WeeklyFood = { name: "Chia", dose: 0.25, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } }

const stored: ParsedSchedule = { maintenanceFoods: [], weeklyFoods: [upTo, days, three], treatmentFoods: [] }

// The page's replaceWeekly: swap one weekly food, leave the rest by reference.
const replaceWeekly = (s: ParsedSchedule, i: number, f: WeeklyFood): ParsedSchedule => {
  const next = [...s.weeklyFoods]
  next[i] = f
  return { ...s, weeklyFoods: next }
}
// parsed_data is jsonb: what Save writes is what the next load reads.
const roundTrip = (s: ParsedSchedule): ParsedSchedule => JSON.parse(JSON.stringify(s))

describe("Edit Foods: blank-display cadences", () => {
  it("shows max and cycle-day foods as blank (the accepted display)", () => {
    expect(weeklyTarget(upTo)).toBeNull()
    expect(weeklyTarget(days)).toBeNull()
  })

  it("saving without touching them preserves their stored cadence", () => {
    const afterSave = roundTrip(stored)
    expect(afterSave.weeklyFoods[0]).toEqual(upTo)
    expect(afterSave.weeklyFoods[1]).toEqual(days)
  })

  it("editing a sibling food and saving still preserves them", () => {
    const edited = replaceWeekly(stored, 2, setWeeklyTarget(three, 5))
    const afterSave = roundTrip(edited)
    expect(afterSave.weeklyFoods[0]).toEqual(upTo)
    expect(afterSave.weeklyFoods[1]).toEqual(days)
    expect(afterSave.weeklyFoods[2].cadence).toEqual({ kind: "minPerWeek", count: 5 })
  })

  it("clearing a field changes the in-memory copy only, not the stored schedule", () => {
    const before = roundTrip(stored)
    const cleared = replaceWeekly(stored, 2, setWeeklyTarget(three, null))
    expect(cleared.weeklyFoods[2].cadence).toEqual({ kind: "adHoc" })
    expect(stored).toEqual(before)
  })

  it("only the Save handler persists from Edit Foods", () => {
    const src = readFileSync(join(__dirname, "../app/edit-foods/page.tsx"), "utf8")
    const calls = src.match(/saveSchedule\(/g) ?? []
    expect(calls).toHaveLength(1)
    // Task 66: the write lives in persist(), used by the Save button (handleSave) and the unsaved-changes prompt.
    const persist = src.slice(src.indexOf("async function persist"), src.indexOf("async function handleSave"))
    expect(persist).toContain("await saveSchedule(schedule)")
    expect(src).toContain("const error = await persist()")
    expect(src).toMatch(/<button onClick=\{handleSave\}/)
  })
})
