import { FoodGroup, ParsedSchedule } from "./types"

export type GroupRemovalReason = "split" | "missing"
export type GroupRemoval = { group: FoodGroup; reason: GroupRemovalReason }

/** Which maintenance section a food is in, by exact name (DB1). */
export function foodSection(name: string, schedule: ParsedSchedule): "daily" | "weekly" | null {
  if (schedule.maintenanceFoods.some(f => f.name === name)) return "daily"
  if (schedule.weeklyFoods.some(f => f.name === name)) return "weekly"
  return null
}

/**
 * Re-parse and New Cycle (Slice 2a): keep a group only if every member is
 * still in the plan and all members are in the same section.
 */
export function pruneGroups(groups: FoodGroup[], schedule: ParsedSchedule): { kept: FoodGroup[]; removed: GroupRemoval[] } {
  const kept: FoodGroup[] = []
  const removed: GroupRemoval[] = []
  for (const group of groups) {
    const sections = group.foodNames.map(n => foodSection(n, schedule))
    if (sections.length === 0 || sections.includes(null)) removed.push({ group, reason: "missing" })
    else if (new Set(sections).size > 1) removed.push({ group, reason: "split" })
    else kept.push(group)
  }
  return { kept, removed }
}

export function groupRemovalMessage({ group, reason }: GroupRemoval): string {
  const why = reason === "split"
    ? "its foods are now in different sections"
    : "some of its foods are no longer in the plan"
  return `Group "${group.name}" was removed because ${why}. Recreate it if you want it.`
}

/**
 * Settings → Food groups (DB5): a group holds daily foods or weekly foods,
 * never both. A food already in the group stays toggleable so it can be removed.
 */
export function allowedForGroup(memberNames: string[], candidate: string, schedule: ParsedSchedule): boolean {
  if (memberNames.includes(candidate)) return true
  const first = memberNames.map(n => foodSection(n, schedule)).find(s => s !== null)
  return !first || foodSection(candidate, schedule) === first
}
