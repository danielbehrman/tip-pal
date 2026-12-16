import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { getMedicationSessions, classifyDoseLogDay } from "./schedule"
import { MED_TIMES_OPTIONS, frequencyForTimes, timesForFrequency, withTimes, type MedTimes } from "./medicationTimes"
import { addToSchedule, emptySchedule } from "./manualFoods"
import { snapshot } from "./unsavedChanges"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")

const SESSIONS: Record<MedTimes, ("morning" | "evening")[]> = {
  morning: ["morning"],
  evening: ["evening"],
  both: ["morning", "evening"],
}

describe("Task 71 A: the screen allows exactly three values", () => {
  it("1 per day (morning), 1 per day (evening), 2 per day (morning and evening)", () => {
    expect(MED_TIMES_OPTIONS.map(o => o.label)).toEqual([
      "1 per day (morning)",
      "1 per day (evening)",
      "2 per day (morning and evening)",
    ])
  })
})

describe("Task 71 A: each value is added, saved and read back exactly as picked", () => {
  for (const o of MED_TIMES_OPTIONS) {
    it(`${o.label}`, () => {
      const r = addToSchedule(emptySchedule(), { kind: "medication", name: "Cetirizine", dose: "5", unit: "mg", frequency: frequencyForTimes(o.value) }, { allowTreatment: false })
      if (!r.ok) throw new Error(r.error)
      // What is saved is the schedule JSON (schedules.parsed_data); read it back the same way.
      const back = JSON.parse(JSON.stringify(r.schedule))
      const med = back.medications[0]
      expect(med.frequency).toBe(o.frequency)
      expect(timesForFrequency(med.frequency)).toBe(o.value)
      expect(getMedicationSessions(med.frequency)).toEqual(SESSIONS[o.value])
    })
  }
  it("2 per day shows in both the morning and the evening, not once", () => {
    expect(getMedicationSessions(frequencyForTimes("both"))).toEqual(["morning", "evening"])
  })
  it("no choice made (blank) is 1 per day in the morning", () => {
    const r = addToSchedule(emptySchedule(), { kind: "medication", name: "X", dose: "1", unit: "", frequency: "" }, { allowTreatment: false })
    if (!r.ok) throw new Error(r.error)
    expect(timesForFrequency(r.schedule.medications![0].frequency)).toBe("morning")
  })
})

describe("Task 71 A: root cause, frequency wordings that meant 2 a day read as 1", () => {
  const twice = [
    "2 times per day", "2 per day", "2 a day", "2/day", "2 x daily", "2x daily", "2x", "2 times",
    "two times a day", "twice a day", "twice daily", "BID", "every 12 hours", "q12h",
    "morning and evening", "AM and PM", "3 times a day",
  ]
  for (const f of twice) it(`"${f}" is morning and evening`, () => expect(getMedicationSessions(f)).toEqual(["morning", "evening"]))
  const morning = ["once daily", "1 per day", "daily", "every morning", "take 2 tablets daily", "2 mg daily", ""]
  for (const f of morning) it(`"${f}" is morning only`, () => expect(getMedicationSessions(f)).toEqual(["morning"]))
  const evening = ["once daily in the evening", "at bedtime", "every night", "1 per day pm"]
  for (const f of evening) it(`"${f}" is evening only`, () => expect(getMedicationSessions(f)).toEqual(["evening"]))
})

describe("Task 71 A: changing the choice on an existing medication", () => {
  it("a parsed wording that already means the choice is kept as written", () => {
    const med = { name: "Flovent", dose: "44", unit: "mcg", frequency: "2 puffs twice daily" }
    expect(withTimes(med, "both")).toBe(med)
  })
  it("a different choice stores that choice's frequency", () => {
    const med = { name: "Flovent", dose: "44", unit: "mcg", frequency: "once daily" }
    for (const o of MED_TIMES_OPTIONS) expect(timesForFrequency(withTimes(med, o.value).frequency)).toBe(o.value)
  })
})

describe("Task 71 A: the screens use the fixed choice, not free text", () => {
  it("Edit Foods add form", () => {
    const src = read("app", "edit-foods", "page.tsx")
    expect(src).toContain("{MED_TIMES_LABEL}")
    expect(src).toMatch(/frequency: frequencyForTimes\(e\.target\.value as MedTimes\)/)
    expect(src).not.toContain('placeholder="once daily"')
  })
  it("parse review (onboarding)", () => {
    const src = read("components", "ScheduleReview.tsx")
    expect(src).toMatch(/updateMedication\(i, withTimes\(med, e\.target\.value as MedTimes\)\)/)
    expect(src).not.toMatch(/frequency: e\.target\.value/)
  })
  it("the parse logic and the AI prompt are untouched (Task 71 D)", () => {
    expect(read("lib", "server", "parseCore.ts")).toContain('Set frequency to how often it\'s given (e.g. "once daily", "twice daily").')
  })
})

describe("Task 71 A: History counts a 2 per day medication twice", () => {
  it("a day with only the morning dose checked is not complete", () => {
    const s = { ...emptySchedule(), treatmentFoods: [{ name: "Egg", weeks: [{ week: 1, dose: 1, unit: "mg", isFinal: false }] }], medications: [{ name: "Zyrtec", dose: "5", unit: "mg", frequency: "2 per day" }] }
    const entry = { week: 1, day: 1, checkedFoods: { "evening-Egg": true, "morning-med-Zyrtec": true }, scheduleSnapshot: s } as unknown as Parameters<typeof classifyDoseLogDay>[0]
    expect(classifyDoseLogDay(entry, s)).toBe("treatment-complete")
    const both = { ...entry, checkedFoods: { ...entry.checkedFoods, "evening-med-Zyrtec": true } } as typeof entry
    expect(classifyDoseLogDay(both, s)).toBe("complete")
    expect(snapshot(s)).toContain("2 per day")
  })
})
