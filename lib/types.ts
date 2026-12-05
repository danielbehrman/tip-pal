export interface MaintenanceFood {
  name: string
  dose: number
  unit: string
  capped: boolean
  prepNote: string | null
}

/**
 * How often a food is due per cycle week. Standalone so treatment or daily
 * foods can reuse it later; in Slice 1 only WeeklyFood carries it.
 */
export type Cadence =
  | { kind: "minPerWeek"; count: number }
  | { kind: "maxPerWeek"; count: number }
  | { kind: "cycleDays"; days: number[] }
  | { kind: "adHoc" }

export interface WeeklyFood {
  name: string
  dose: number
  unit: string
  prepNote: string | null
  /** Missing means min per week 1, so schedules saved before Slice 1 keep working. */
  cadence?: Cadence
  /** The plan-of-care section header as written, e.g. "3 / Week". */
  cadenceText?: string
  /** The header was not recognized. Edit Foods asks the family to check it. */
  cadenceNeedsReview?: boolean
}

export interface TreatmentWeek {
  week: number
  dose: number
  unit: string
  isFinal: boolean
}

export interface TreatmentFood {
  name: string
  weeks: TreatmentWeek[]
}

export interface RecommendedFood {
  name: string
  dose: number
  unit: string
  frequencyPerWeek: string
}

export interface Medication {
  name: string
  dose: string
  unit: string
  frequency: string
}

export interface FoodGroup {
  id: string           // client-generated UUID — never changes for the life of the group
  name: string         // display name, e.g. "Jam"
  foodNames: string[]  // matches MaintenanceFood.name or WeeklyFood.name exactly
  sortOrder: number    // display order within the group list (not used in daily view ordering)
}

export interface ParsedSchedule {
  maintenanceFoods: MaintenanceFood[]
  weeklyFoods: WeeklyFood[]
  treatmentFoods: TreatmentFood[]
  recommendedFoods?: RecommendedFood[]
  medications?: Medication[]
  visitNumber?: string
  /** The upcoming visit, only from an explicit next-visit line in the notes (Slice 2a). */
  nextVisitNumber?: string
  appointmentDate?: string
}

export interface DoseLogDay {
  id: string
  week: number
  day: number
  completedAt: string
  doseDate: string
  rampFinalized: boolean
  checkedFoods: Record<string, boolean>
  scheduleSnapshot: ParsedSchedule | null
  morningSkipped: boolean
  eveningSkipped: boolean
}

export interface DoseState {
  currentWeek: number
  currentDay: number
  checkedFoods: Record<string, boolean>
  morningSkipped?: boolean
  eveningSkipped?: boolean
  completedDays?: Record<string, Record<string, boolean>>
  cycleStartDate: string
  skipCount: number
  recommendedFoodCounts?: Record<string, Record<string, number>>
}

export interface FoodProgress {
  foodName: string
  week: number
  day: number
  completedDays: number
  lastCompletedAt: string | null
  anchorWeek: number
  anchorDay: number
  anchorAt: string
}

export interface RampStep {
  dose: number
  unit: string
  days: number
}

export interface RampTreatmentFood {
  name: string
  steps: RampStep[]
  returnDose: number
  returnUnit: string
  wasCapped: boolean
  currentStep: number
  daysInStep: number
  complete: boolean
}

export interface RampMaintenanceFood {
  name: string
  steps: RampStep[]
  currentStep: number
  daysInStep: number
  complete: boolean
}

export interface ReactionRamp {
  active: boolean
  startedAt: string
  rampDay: number
  startedAtWeek: number
  startedAtDay: number
  treatmentFoods: RampTreatmentFood[]
  maintenanceFoods: RampMaintenanceFood[]
}

export interface PreviousRamp {
  startedAt: string
  endedAt: string
  rampDayCount: number
  treatmentFoods: RampTreatmentFood[]
  maintenanceFoods: RampMaintenanceFood[]
}

export interface RampDoseOverride {
  dose: number
  unit: string
  capped?: boolean
}
