import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { addToSchedule, emptySchedule } from "./manualFoods"

const add = (kind: "daily" | "weekly" | "treatment" | "medication", extra: Record<string, string> = {}, allowTreatment = true) =>
  addToSchedule(emptySchedule(), { kind, name: "Peanut", dose: "1", unit: "tsp", ...extra }, { allowTreatment })

describe("D9: add foods and medications by hand", () => {
  it("adds a daily food", () => {
    const r = add("daily")
    expect(r.ok && r.schedule.maintenanceFoods).toEqual([{ name: "Peanut", dose: 1, unit: "tsp", capped: false, prepNote: null }])
  })
  it("adds a weekly food with a target (blank means 1)", () => {
    const r1 = add("weekly", { timesPerWeek: "3" })
    expect(r1.ok && r1.schedule.weeklyFoods[0].cadence).toEqual({ kind: "minPerWeek", count: 3 })
    const r2 = add("weekly")
    expect(r2.ok && r2.schedule.weeklyFoods[0].cadence).toEqual({ kind: "minPerWeek", count: 1 })
    expect(add("weekly", { timesPerWeek: "9" }).ok).toBe(false)
  })
  it("adds a treatment food with a week 1 dose, only when allowed", () => {
    const r = add("treatment", { unit: "mg", dose: "50" })
    expect(r.ok && r.schedule.treatmentFoods).toEqual([{ name: "Peanut", weeks: [{ week: 1, dose: 50, unit: "mg", isFinal: false }] }])
    const blocked = add("treatment", {}, false)
    expect(blocked.ok).toBe(false)
  })
  it("adds a medication with a default frequency", () => {
    const r = addToSchedule(emptySchedule(), { kind: "medication", name: "Cetirizine", dose: "5", unit: "mg" }, { allowTreatment: false })
    expect(r.ok && r.schedule.medications).toEqual([{ name: "Cetirizine", dose: "5", unit: "mg", frequency: "once daily" }])
  })
  it("refuses blank names, bad doses and duplicates", () => {
    expect(add("daily", { name: "  " }).ok).toBe(false)
    expect(add("daily", { dose: "lots" }).ok).toBe(false)
    expect(add("daily", { dose: "" }).ok).toBe(false)
    const first = add("daily")
    expect(first.ok).toBe(true)
    if (first.ok) expect(addToSchedule(first.schedule, { kind: "weekly", name: "peanut", dose: "1", unit: "" }, { allowTreatment: true }).ok).toBe(false)
  })
  it("does not change anything else in the schedule", () => {
    const base = { ...emptySchedule(), maintenanceFoods: [{ name: "Egg", dose: 2, unit: "g", capped: true, prepNote: "Baked" }] }
    const r = addToSchedule(base, { kind: "medication", name: "Cetirizine", dose: "5", unit: "mg" }, { allowTreatment: false })
    expect(r.ok && r.schedule.maintenanceFoods).toEqual(base.maintenanceFoods)
  })
})

describe("D9: a new account can skip parsing", () => {
  it("setup offers manual entry, saves an empty schedule and opens Edit Foods in setup mode", () => {
    const setup = readFileSync(join(__dirname, "..", "app", "setup", "page.tsx"), "utf8")
    expect(setup).toMatch(/await saveSchedule\(emptySchedule\(\)\)/)
    expect(setup).toMatch(/router\.push\("\/edit-foods\?setup=1"\)/)
    expect(setup).toMatch(/onManual=\{handleManual\}/)
  })
  it("Edit Foods has the add panel and continues to onboarding in setup mode", () => {
    const edit = readFileSync(join(__dirname, "..", "app", "edit-foods", "page.tsx"), "utf8")
    expect(edit).toMatch(/addToSchedule\(schedule, addInput, \{ allowTreatment: !onboarded \}\)/)
    expect(edit).toMatch(/if \(!error && setupMode\) router\.replace\("\/onboarding"\)/)
  })
})
