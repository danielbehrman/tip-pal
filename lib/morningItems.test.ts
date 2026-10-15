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
