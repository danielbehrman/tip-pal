import { describe, it, expect } from "vitest"
import { pruneGroups, groupRemovalMessage, foodSection, allowedForGroup } from "./groups"
import { FoodGroup, ParsedSchedule } from "./types"

const m = (name: string) => ({ name, dose: 1, unit: "tsp", capped: false, prepNote: null })
const w = (name: string) => ({ name, dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } })
const sched = (daily: string[], weekly: string[]): ParsedSchedule =>
  ({ maintenanceFoods: daily.map(m), weeklyFoods: weekly.map(w), treatmentFoods: [], recommendedFoods: [], medications: [] })
const g = (id: string, name: string, foodNames: string[]): FoodGroup => ({ id, name, foodNames, sortOrder: 0 })

describe("pruneGroups", () => {
  it("keeps an all-daily and an all-weekly group", () => {
    const s = sched(["Egg", "Jam"], ["Sesame", "Flax"])
    const groups = [g("a", "Breakfast", ["Egg", "Jam"]), g("b", "Seeds", ["Sesame", "Flax"])]
    expect(pruneGroups(groups, s)).toEqual({ kept: groups, removed: [] })
  })
  it("removes a group split across daily and weekly (Jammy)", () => {
    const s = sched(["Strawberry Jam"], ["Peanut Butter"])
    const jammy = g("j", "Jammy", ["Strawberry Jam", "Peanut Butter"])
    expect(pruneGroups([jammy], s)).toEqual({ kept: [], removed: [{ group: jammy, reason: "split" }] })
  })
  it("removes a group with a member no longer in the plan", () => {
    const grp = g("a", "Breakfast", ["Egg", "Jam"])
    expect(pruneGroups([grp], sched(["Egg"], []))).toEqual({ kept: [], removed: [{ group: grp, reason: "missing" }] })
  })
  it("reports missing before split when both apply", () => {
    const grp = g("a", "Mixed", ["Egg", "Sesame", "Gone"])
    expect(pruneGroups([grp], sched(["Egg"], ["Sesame"])).removed[0].reason).toBe("missing")
  })
  it("matches names exactly (DB1)", () => {
    const s = sched(["Jam (strawberry)", "Egg"], [])
    expect(pruneGroups([g("a", "B", ["Jam", "Egg"])], s).removed[0].reason).toBe("missing")
  })
  it("treats an empty group as missing", () => {
    expect(pruneGroups([g("e", "Empty", [])], sched(["Egg"], [])).removed[0].reason).toBe("missing")
  })
  it("counts only daily and weekly foods as present", () => {
    const s = { ...sched(["Egg"], []), recommendedFoods: [{ name: "Jam", dose: 1, unit: "tsp", frequencyPerWeek: "3-5" }] }
    expect(pruneGroups([g("a", "B", ["Egg", "Jam"])], s).removed[0].reason).toBe("missing")
  })
  it("keeps order and never mutates the input", () => {
    const groups = [g("a", "A", ["Egg"]), g("b", "B", ["Gone"]), g("c", "C", ["Sesame"])]
    const copy = JSON.parse(JSON.stringify(groups))
    const out = pruneGroups(groups, sched(["Egg"], ["Sesame"]))
    expect(out.kept.map(x => x.id)).toEqual(["a", "c"])
    expect(groups).toEqual(copy)
  })
  it("no groups gives nothing", () => {
    expect(pruneGroups([], sched(["Egg"], []))).toEqual({ kept: [], removed: [] })
  })
})

describe("groupRemovalMessage", () => {
  it("names the group and explains each reason", () => {
    expect(groupRemovalMessage({ group: g("j", "Jammy", []), reason: "split" }))
      .toBe('Group "Jammy" was removed because its foods are now in different sections. Recreate it if you want it.')
    expect(groupRemovalMessage({ group: g("j", "Jammy", []), reason: "missing" }))
      .toBe('Group "Jammy" was removed because some of its foods are no longer in the plan. Recreate it if you want it.')
  })
})

describe("foodSection", () => {
  it("names the section", () => {
    const s = sched(["Egg"], ["Sesame"])
    expect(foodSection("Egg", s)).toBe("daily")
    expect(foodSection("Sesame", s)).toBe("weekly")
    expect(foodSection("Nope", s)).toBeNull()
  })
})

describe("allowedForGroup (DB5)", () => {
  const s = sched(["Egg", "Jam"], ["Sesame", "Flax"])
  it("any food can start a group", () => {
    expect(allowedForGroup([], "Sesame", s)).toBe(true)
    expect(allowedForGroup([], "Egg", s)).toBe(true)
  })
  it("same section is allowed", () => {
    expect(allowedForGroup(["Egg"], "Jam", s)).toBe(true)
    expect(allowedForGroup(["Sesame"], "Flax", s)).toBe(true)
  })
  it("the other section is blocked", () => {
    expect(allowedForGroup(["Egg"], "Sesame", s)).toBe(false)
    expect(allowedForGroup(["Sesame"], "Egg", s)).toBe(false)
  })
  it("a food already in the group stays toggleable so a mixed group can be fixed", () => {
    expect(allowedForGroup(["Egg", "Sesame"], "Sesame", s)).toBe(true)
  })
  it("stale member names do not decide the section", () => {
    expect(allowedForGroup(["Gone"], "Sesame", s)).toBe(true)
  })
})
