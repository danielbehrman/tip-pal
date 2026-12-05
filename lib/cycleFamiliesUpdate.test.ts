import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildCycleFamiliesUpdate } from "./supabase"

const g = { id: "a", name: "A", foodNames: ["Egg"], sortOrder: 0 }

describe("cycle families update (Slice 2a Task 27)", () => {
  it("writes food_groups only when given", () => {
    expect(Object.keys(buildCycleFamiliesUpdate([], "12", null, [g])).sort())
      .toEqual(["food_groups", "next_appointment_date", "previous_cycles", "reaction_ramp", "visit_number"])
    expect(Object.keys(buildCycleFamiliesUpdate([], "12", null, null)).sort())
      .toEqual(["next_appointment_date", "previous_cycles", "reaction_ramp", "visit_number"])
  })
  it("carries the values through, including an empty group list", () => {
    const u = buildCycleFamiliesUpdate([{ x: 1 }], "Tolerance Visit 1", "2027-01-10", [])
    expect(u.previous_cycles).toEqual([{ x: 1 }])
    expect(u.visit_number).toBe("Tolerance Visit 1")
    expect(u.next_appointment_date).toBe("2027-01-10")
    expect(u.food_groups).toEqual([])
  })
  it("keeps the existing ramp reset unchanged", () => {
    expect(buildCycleFamiliesUpdate([], null, null, null).reaction_ramp).toEqual({
      active: false, startedAt: "", rampDay: 0, startedAtWeek: 0, startedAtDay: 0, treatmentFoods: [], maintenanceFoods: [],
    })
  })
  it("adds no new table writes: still families select, families update, schedules upsert, dose_state upsert", () => {
    const src = readFileSync(join(__dirname, "supabase.ts"), "utf8")
    const start = src.indexOf("export async function archiveAndStartNewCycle")
    const end = src.indexOf("\nexport ", start + 10)
    const fn = src.slice(start, end === -1 ? undefined : end)
    expect(fn.match(/\.from\("(\w+)"\)/g)).toEqual(['.from("families")', '.from("families")', '.from("schedules")', '.from("dose_state")'])
  })
})
