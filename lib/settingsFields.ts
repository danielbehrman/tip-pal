// Task 71 B: the Settings fields that are stored only when Save is tapped. These,
// and only these, count as an edit for the "Save changes?" prompt. Everything
// else on Settings saves the moment it changes and never prompts.
import type { Medication } from "./types"

export interface SettingsSaveFields {
  childName: string
  appointmentDate: string
  visitNumber: string
  morningReminder: string
  eveningReminder: string
  medications: Medication[]
}

export const SETTINGS_SAVE_FIELDS: ReadonlyArray<keyof SettingsSaveFields> = [
  "childName",
  "appointmentDate",
  "visitNumber",
  "morningReminder",
  "eveningReminder",
  "medications",
]

/**
 * Controls on Settings that save on change (or are actions), with the handler
 * that does it. None of them is part of SettingsSaveFields.
 */
export const SETTINGS_SAVE_ON_CHANGE: Readonly<Record<string, string>> = {
  "Child photo (add or remove)": "handlePhotoChange / handleRemovePhoto",
  "Travel day": "handleTravelChange",
  "Treatment food position": "saveFoodPosition",
  "Food groups": "handleGroupsChange",
  "Cancel reaction ramp": "handleCancelRamp",
  "Reminders on or off (web)": "handleSubscribe / handleUnsubscribe",
}
