"use client"

import { useState } from "react"
import { FoodGroup, WeeklyFood } from "@/lib/types"
import { WeeklyFoodStatus, formatGivenTag, weeklyFoodCheckAction, weeklyGroupCheckKeys } from "@/lib/schedule"
import { buildWeeklyItems } from "@/lib/morningItems"
import FoodItem from "./FoodItem"
import FoodGroupRow from "./FoodGroupRow"
import ConfirmSheet from "./ui/ConfirmSheet"

export type WeeklySectionStatus =
  | { kind: "ok"; status: WeeklyFoodStatus }
  | { kind: "error" }
  | { kind: "none" }

interface WeeklyFoodsSectionProps {
  weeklyFoods: WeeklyFood[]
  foodGroups: FoodGroup[]
  /** The target day's own checks. A box means "given today". */
  checkedFoods: Record<string, boolean>
  /** The day being shown. Null for the Upcoming preview. */
  targetDate: string | null
  status: WeeklySectionStatus
  disabled: boolean
  onCheck: (key: string, val: boolean) => void
}

export default function WeeklyFoodsSection({
  weeklyFoods,
  foodGroups,
  checkedFoods,
  targetDate,
  status,
  disabled,
  onCheck,
}: WeeklyFoodsSectionProps) {
  const [expanded, setExpanded] = useState(false)
  const [pending, setPending] = useState<{ keys: string[]; message: string } | null>(null)
  if (weeklyFoods.length === 0) return null

  const items = buildWeeklyItems(weeklyFoods, foodGroups)
  const s = status.kind === "ok" ? status.status : null
  const done = !!s?.allGiven

  function givenElsewhere(name: string): string[] {
    return (s?.givenDates.get(name) ?? []).filter(d => d !== targetDate)
  }

  // Spec rule 7: a give past the food's target asks first. Cancel writes nothing.
  function checkFood(key: string, val: boolean) {
    const name = key.slice("morning-weekly-".length)
    const action = weeklyFoodCheckAction(name, val, s, targetDate)
    if (action.kind === "confirm") setPending({ keys: [key], message: action.message })
    else onCheck(key, val)
  }

  return (
    <div className="mb-[7px]">
      {/* Header: expand/collapse only. The badge is derived and never a control. */}
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 rounded-[14px] px-3 py-[10px] text-left"
        style={{
          background: done ? "var(--color-bg-secondary)" : "#fff",
          border: done ? "1.5px solid var(--color-primary-mid)" : "0.5px solid var(--color-primary-border)",
        }}
      >
        <span className="font-medium" style={{ fontSize: 15, color: "var(--color-text-primary)" }}>
          Weekly maintenance foods
        </span>
        <span className="flex items-center gap-2 flex-shrink-0">
          {s && (
            <span
              className="font-semibold"
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 999,
                background: done ? "var(--color-primary-mid)" : "var(--color-bg-secondary)",
                color: done ? "#fff" : "var(--color-primary-mid)",
              }}
            >
              {s.givenCount} of {s.total} this week{done ? " · Done" : ""}
            </span>
          )}
          {status.kind === "error" && (
            <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>Couldn&apos;t load this week</span>
          )}
          <svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true">
            <path
              d={expanded ? "M1 5L5 1L9 5" : "M1 1L5 5L9 1"}
              stroke="var(--color-text-muted)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {expanded && (
        <div className="ml-4 mt-[7px]">
          {items.map(item => {
            if (item.type === "group") {
              const names = item.foods.map(({ food }) => food.name)
              const dates = [...new Set(names.flatMap(givenElsewhere))].sort()
              return (
                <FoodGroupRow
                  key={`weekly-group-${item.group.id}`}
                  group={item.group}
                  foods={item.foods}
                  checkedFoods={checkedFoods}
                  disabled={disabled}
                  onCheck={checkFood}
                  onGroupToggle={() => {
                    const action = weeklyGroupCheckKeys(names, checkedFoods, s, targetDate)
                    if (action.kind === "confirm") setPending({ keys: action.keys, message: action.message })
                    else action.keys.forEach(k => onCheck(k, action.value))
                  }}
                  givenTag={formatGivenTag(dates, targetDate) ?? undefined}
                  given={names.every(n => givenElsewhere(n).length > 0)}
                />
              )
            }
            const key = `${item.prefix}-${item.food.name}`
            return (
              <FoodItem
                key={key}
                name={item.food.name}
                dose={item.food.dose}
                unit={item.food.unit}
                prepNote={item.food.prepNote ?? null}
                capped={false}
                session="morning"
                isWeekly
                checked={!!checkedFoods[key]}
                disabled={disabled}
                onChange={val => checkFood(key, val)}
                givenTag={formatGivenTag(givenElsewhere(item.food.name), targetDate) ?? undefined}
              />
            )
          })}
        </div>
      )}
      {pending && (
        <ConfirmSheet
          message={pending.message}
          confirmLabel="Record"
          onConfirm={() => { pending.keys.forEach(k => onCheck(k, true)); setPending(null) }}
          onCancel={() => setPending(null)}
        />
      )}
    </div>
  )
}
