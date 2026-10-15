import { FoodGroup, MaintenanceFood, WeeklyFood } from "./types"

type GroupedItem<F, P extends string> =
  | { type: "standalone"; food: F; prefix: P }
  | { type: "group"; group: FoodGroup; foods: Array<{ food: F; prefix: P }> }

export type MorningItem = GroupedItem<MaintenanceFood, "morning">
export type WeeklyItem = GroupedItem<WeeklyFood, "morning-weekly">

// A group is emitted once, at its first member's position in `foods`, with
// only the members present in `foods`. Groups are all-daily or all-weekly,
// so each group surfaces in exactly one of the two lists.
function buildGroupedItems<F extends { name: string }, P extends string>(
  foods: F[],
  groups: FoodGroup[],
  prefix: P
): GroupedItem<F, P>[] {
  const foodToGroup = new Map<string, FoodGroup>()
  for (const group of groups) {
    for (const name of group.foodNames) foodToGroup.set(name, group)
  }
  const emitted = new Set<string>()
  const items: GroupedItem<F, P>[] = []
  for (const food of foods) {
    const group = foodToGroup.get(food.name)
    if (!group) {
      items.push({ type: "standalone", food, prefix })
      continue
    }
    if (emitted.has(group.id)) continue
    emitted.add(group.id)
    const members = foods.filter(f => group.foodNames.includes(f.name)).map(f => ({ food: f, prefix }))
    items.push({ type: "group", group, foods: members })
  }
  return items
}

export function buildMorningItems(maintenanceFoods: MaintenanceFood[], groups: FoodGroup[]): MorningItem[] {
  return buildGroupedItems(maintenanceFoods, groups, "morning")
}

export function buildWeeklyItems(weeklyFoods: WeeklyFood[], groups: FoodGroup[]): WeeklyItem[] {
  return buildGroupedItems(weeklyFoods, groups, "morning-weekly")
}
