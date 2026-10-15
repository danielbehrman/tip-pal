"use client"

import type { ReactNode } from "react"
import { ParsedSchedule, FoodGroup, Medication, RampDoseOverride } from "@/lib/types"
import { getMedicationSessions } from "@/lib/schedule"
import { buildMorningItems } from "@/lib/morningItems"
import FoodItem from "./FoodItem"
import FoodGroupRow from "./FoodGroupRow"
import SectionHeader from "./ui/SectionHeader"

interface MorningSectionProps {
  schedule: ParsedSchedule
  checkedFoods: Record<string, boolean>
  onCheck: (key: string, val: boolean) => void
  isFutureDay: boolean
  isPastDay: boolean
  foodGroups: FoodGroup[]
  maintenanceRampOverrides?: Map<string, RampDoseOverride>
  /** Rendered after the daily maintenance foods, before morning meds. */
  weeklySection?: ReactNode
}

function getMorningMedications(medications: Medication[] | undefined): Medication[] {
  if (!medications?.length) return []
  return medications.filter(med => getMedicationSessions(med.frequency).includes("morning"))
}

export default function MorningSection({
  schedule,
  checkedFoods,
  onCheck,
  isFutureDay,
  isPastDay,
  foodGroups,
  maintenanceRampOverrides = new Map(),
  weeklySection,
}: MorningSectionProps) {
  const items = buildMorningItems(schedule.maintenanceFoods, foodGroups)
  const morningMeds = getMorningMedications(schedule.medications)

  // Count: all food items (groups count as 1) + medications
  const itemCount = items.length + morningMeds.length

  return (
    <section className="mb-5">
      <SectionHeader session="morning" label="Morning" count={itemCount} />
      <div>
        {items.map(item => {
          if (item.type === "group") {
            return (
              <FoodGroupRow
                key={`group-${item.group.id}`}
                group={item.group}
                foods={item.foods}
                checkedFoods={checkedFoods}
                disabled={isFutureDay || isPastDay}
                onCheck={onCheck}
                maintenanceRampOverrides={maintenanceRampOverrides}
              />
            )
          }
          const key = `${item.prefix}-${item.food.name}`
          const rampOverride = maintenanceRampOverrides.get(item.food.name)
          return (
            <FoodItem
              key={key}
              name={item.food.name}
              dose={rampOverride?.dose ?? item.food.dose}
              unit={rampOverride?.unit ?? item.food.unit}
              prepNote={item.food.prepNote ?? null}
              capped={item.food.capped}
              session="morning"
              isWeekly={false}
              isContinuing={false}
              checked={!!checkedFoods[key]}
              disabled={isFutureDay || isPastDay}
              onChange={val => onCheck(key, val)}
            />
          )
        })}
        {weeklySection}
        {morningMeds.map(med => {
          const key = `morning-med-${med.name}`
          return (
            <FoodItem
              key={key}
              name={med.name}
              dose={med.dose}
              unit={med.unit}
              prepNote={null}
              capped={false}
              session="med"
              checked={!!checkedFoods[key]}
              disabled={isFutureDay || isPastDay}
              onChange={val => onCheck(key, val)}
            />
          )
        })}
      </div>
    </section>
  )
}
