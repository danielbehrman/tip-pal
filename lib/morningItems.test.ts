import { describe, it, expect } from "vitest"
import { buildMorningItems, buildWeeklyItems } from "./morningItems"
import { FoodGroup, MaintenanceFood, WeeklyFood } from "./types"

const milk: MaintenanceFood = { name: "Milk", dose: 60, unit: "ml", capped: false, prepNote: null }
const egg: MaintenanceFood = { name: "Egg", dose: 1, unit: "g", capped: false, prepNote: null }
const jam: MaintenanceFood = { name: "Jam", dose: 1, unit: "tsp", capped: false, prepNote: null }
const sesame: WeeklyFood = { name: "Sesame", dose: 1, unit: "tsp", prepNote: null }
const flax: WeeklyFood = { name: "Flax", dose: 1, unit: "tsp", prepNote: null }
const hemp: WeeklyFood = { name: "Hemp", dose: 1, unit: "tsp", prepNote: null }

const dailyGroup: FoodGroup = { id: "g-daily", name: "Breakfast", foodNames: ["Egg", "Jam"], sortOrder: 0 }
const weeklyGroup: FoodGroup = { id: "g-weekly", name: "Seeds", foodNames: ["Sesame", "Flax"], sortOrder: 1 }

describe("buildMorningItems", () => {
  it("emits daily standalone foods and daily groups only — never weekly foods or weekly groups", () => {
    const items = buildMorningItems([milk, egg, jam], [dailyGroup, weeklyGroup])
    expect(items).toEqual([
      { type: "standalone", food: milk, prefix: "morning" },
      { type: "group", group: dailyGroup, foods: [{ food: egg, prefix: "morning" }, { food: jam, prefix: "morning" }] },
    ])
  })
})

describe("buildWeeklyItems", () => {
  it("emits weekly standalone foods and weekly groups, in schedule order", () => {
    const items = buildWeeklyItems([sesame, hemp, flax], [dailyGroup, weeklyGroup])
    expect(items).toEqual([
      { type: "group", group: weeklyGroup, foods: [{ food: sesame, prefix: "morning-weekly" }, { food: flax, prefix: "morning-weekly" }] },
      { type: "standalone", food: hemp, prefix: "morning-weekly" },
    ])
  })

  it("returns nothing for an empty weekly list", () => {
    expect(buildWeeklyItems([], [weeklyGroup])).toEqual([])
  })
})

describe("groups render only when whole in one list (Bug B, DB2)", () => {
  const split: FoodGroup = { id: "g-split", name: "Jammy", foodNames: ["Jam", "Sesame"], sortOrder: 2 }
  it("daily list draws the daily member as a standalone row", () => {
    expect(buildMorningItems([milk, jam], [split]).map(i => i.type)).toEqual(["standalone", "standalone"])
  })
  it("weekly list draws the weekly member as a standalone row", () => {
    expect(buildWeeklyItems([sesame, hemp], [split]).map(i => i.type)).toEqual(["standalone", "standalone"])
  })
  it("a split group never appears as a group in either section", () => {
    const groupsIn = [...buildMorningItems([milk, jam], [split]), ...buildWeeklyItems([sesame, hemp], [split])]
      .filter(i => i.type === "group")
    expect(groupsIn).toHaveLength(0)
  })
  it("a group with a stale member draws its present members standalone", () => {
    const stale: FoodGroup = { id: "g-stale", name: "Old", foodNames: ["Egg", "Gone"], sortOrder: 3 }
    expect(buildMorningItems([egg], [stale]).map(i => i.type)).toEqual(["standalone"])
  })
  it("a whole group still renders once, with all members", () => {
    const items = buildMorningItems([egg, milk, jam], [dailyGroup])
    const groups = items.filter(i => i.type === "group")
    expect(groups).toHaveLength(1)
    expect(groups[0].type === "group" && groups[0].foods.map(f => f.food.name)).toEqual(["Egg", "Jam"])
  })
  it("a past snapshot with the group whole still draws it as a group", () => {
    const pastJammy: FoodGroup = { id: "g-j", name: "Jammy", foodNames: ["Jam", "Egg"], sortOrder: 0 }
    expect(buildMorningItems([jam, egg], [pastJammy])[0].type).toBe("group")
  })
})
