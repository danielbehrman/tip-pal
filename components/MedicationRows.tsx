"use client"

// Task 71 C: edit every field of a medication (name, dose, unit, times per day)
// and delete it, on Settings and Edit Foods. Changes stay on screen until the
// screen's Save; the "Save changes?" prompt counts them.
import { useState } from "react"
import type { Medication } from "../lib/types"
import { MED_TIMES_LABEL, MED_TIMES_OPTIONS, timesForFrequency, withTimes, type MedTimes } from "../lib/medicationTimes"
import { deleteMedicationText, removeMedicationAt, updateMedicationAt } from "../lib/medicationEdit"
import ConfirmSheet from "./ui/ConfirmSheet"

const field = "px-3 py-2 rounded-lg bg-white text-base"
const border = { border: "0.5px solid var(--color-primary-border)", minHeight: 44 }

export default function MedicationRows({ medications, onChange }: { medications: Medication[]; onChange: (next: Medication[]) => void }) {
  const [deleting, setDeleting] = useState<number | null>(null)
  return (
    <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
      {medications.map((med, i) => (
        <div key={i} className="px-4 py-3 flex flex-col gap-2" style={i > 0 ? { borderTop: "0.5px solid var(--color-primary-border)" } : undefined}>
          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="Medication name"
              value={med.name}
              onChange={e => onChange(updateMedicationAt(medications, i, { name: e.target.value }))}
              autoComplete="off"
              className={`${field} flex-1 min-w-0`}
              style={border}
            />
            <button
              type="button"
              onClick={() => setDeleting(i)}
              className="text-base font-medium px-2"
              style={{ color: "#dc2626", minHeight: 44 }}
            >
              Delete
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              aria-label={`Dose for ${med.name}`}
              placeholder="Dose"
              value={med.dose}
              onChange={e => onChange(updateMedicationAt(medications, i, { dose: e.target.value }))}
              className={`${field} flex-1 min-w-0`}
              style={border}
            />
            <input
              type="text"
              aria-label={`Unit for ${med.name}`}
              placeholder="mg"
              value={med.unit}
              onChange={e => onChange(updateMedicationAt(medications, i, { unit: e.target.value }))}
              autoComplete="off"
              className={`${field} w-24`}
              style={border}
            />
          </div>
          <label className="flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
            {MED_TIMES_LABEL}
            <select
              value={timesForFrequency(med.frequency)}
              onChange={e => onChange(medications.map((m, j) => (j === i ? withTimes(m, e.target.value as MedTimes) : m)))}
              className={`${field} w-full`}
              style={border}
            >
              {MED_TIMES_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>
      ))}
      {deleting !== null && medications[deleting] && (
        <ConfirmSheet
          message={deleteMedicationText(medications[deleting].name)}
          confirmLabel="Delete"
          onConfirm={() => { onChange(removeMedicationAt(medications, deleting)); setDeleting(null) }}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  )
}
