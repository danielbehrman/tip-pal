import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const src = readFileSync(join(__dirname, "../components/GroupsManager.tsx"), "utf8")

describe("GroupsManager: one section per group (Slice 2a Task 29, DB5)", () => {
  it("checks the section rule in both the edit and the create lists", () => {
    expect(src).toMatch(/allowedForGroup\(group\.foodNames, foodName, schedule\)/)
    expect(src).toMatch(/allowedForGroup\(creatingFoods, foodName, schedule\)/)
  })
  it("disables a blocked food and says which section it is in", () => {
    expect((src.match(/disabled=\{inOtherGroup \|\| otherSection\}/g) ?? []).length).toBe(2)
    expect(src).toContain('foodSection(foodName, schedule) === "weekly" ? "(weekly)" : "(daily)"')
  })
  it("flags a group that already mixes sections", () => {
    expect(src).toContain("Mixes daily and non-daily foods, so it shows as separate rows. Untick the foods in one section.")
  })
})
