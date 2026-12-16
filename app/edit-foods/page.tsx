"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ParsedSchedule, MaintenanceFood, WeeklyFood, TreatmentFood, TreatmentWeek, RecommendedFood, Medication } from "@/lib/types"
import { getSession, fetchSchedule, saveSchedule, fetchOnboarded, fetchDoseLogDaysInRange } from "@/lib/supabase"
import { getMedicationSessions, todayDateString } from "@/lib/schedule"
import { addToSchedule, AddInput, AddKind } from "@/lib/manualFoods"
import { weeklyTarget, setWeeklyTarget, confirmCadence, cadenceReviewText } from "@/lib/cadence"
import MedicationRows, { useCheckedTodayNote } from "@/components/MedicationRows"
import { NOTE_CANCELLED_TEXT, allRows, editsNeedingNote, medCheckedToday, medicationsProblem } from "@/lib/medicationEdit"
import { MED_TIMES_LABEL, MED_TIMES_OPTIONS, frequencyForTimes, timesForFrequency, type MedTimes } from "@/lib/medicationTimes"
import { useUnsavedChangesGuard } from "@/components/UnsavedChanges"
import { isDirty, snapshot } from "@/lib/unsavedChanges"

function RowDivider() {
  return <div style={{ height: "0.5px", background: "var(--color-primary-border)", marginLeft: 16 }} />
}

function NumberField({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <input
      type="number"
      value={value}
      onChange={e => onChange(parseFloat(e.target.value) || 0)}
      className="text-sm bg-transparent outline-none border-none text-right w-16"
      style={{ color: "var(--color-text-secondary)" }}
    />
  )
}

function TextField({ value, onChange, width = 60 }: { value: string; onChange: (v: string) => void; width?: number }) {
  return (
    <input
      type="text"
      value={value}
      onChange={e => onChange(e.target.value)}
      className="text-sm bg-transparent outline-none border-none text-right"
      style={{ color: "var(--color-text-secondary)", width }}
    />
  )
}

function TimesPerWeekField({ name, value, onChange }: { name: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={7}
      aria-label={`Times per week for ${name}`}
      placeholder="Any"
      value={value ?? ""}
      onChange={e => {
        const raw = e.target.value.trim()
        if (raw === "") return onChange(null)
        const n = Number(raw)
        if (Number.isInteger(n) && n >= 1 && n <= 7) onChange(n)
      }}
      className="text-sm bg-transparent outline-none border-none text-right w-16"
      style={{ color: "var(--color-text-secondary)" }}
    />
  )
}

export default function EditFoodsPage() {
  const router = useRouter()
  const [schedule, setSchedule] = useState<ParsedSchedule | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  // D9: manual entry. setupMode is the new-account path from setup (?setup=1).
  const [setupMode, setSetupMode] = useState(false)
  const [onboarded, setOnboarded] = useState(true)
  const emptyAdd: AddInput = { kind: "daily", name: "", dose: "", unit: "", timesPerWeek: "", frequency: "" }
  const [addInput, setAddInput] = useState<AddInput>(emptyAdd)
  const [addError, setAddError] = useState<string | null>(null)
  const [addedName, setAddedName] = useState<string | null>(null)
  // Task 66: the schedule as last loaded or saved.
  const [savedSchedule, setSavedSchedule] = useState<string | null>(null)
  // Task 72: medications as saved, which saved row each on-screen row is, and today's check marks.
  const [savedMeds, setSavedMeds] = useState<Medication[]>([])
  const [keptRows, setKeptRows] = useState<number[]>([])
  const [checkedToday, setCheckedToday] = useState<Record<string, boolean>>({})
  const { ask: askCheckedNote, sheet: checkedNoteSheet } = useCheckedTodayNote()

  useEffect(() => {
    async function load() {
      const session = await getSession().catch(() => null)
      if (!session) { router.replace("/login"); return }
      setSetupMode(new URLSearchParams(window.location.search).get("setup") === "1")
      const s = await fetchSchedule().catch(() => null)
      if (!s) { router.replace("/setup"); return }
      setOnboarded(await fetchOnboarded().catch(() => true))
      setSchedule(s)
      setSavedSchedule(snapshot(s))
      setSavedMeds(s.medications ?? [])
      setKeptRows(allRows(s.medications ?? []))
      try {
        const [today] = await fetchDoseLogDaysInRange(todayDateString(), todayDateString())
        setCheckedToday(today?.checkedFoods ?? {})
      } catch {}
    }
    load()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function updateMaintenance(index: number, patch: Partial<MaintenanceFood>) {
    setSchedule(prev => {
      if (!prev) return prev
      const next = [...prev.maintenanceFoods]
      next[index] = { ...next[index], ...patch }
      return { ...prev, maintenanceFoods: next }
    })
  }

  function updateWeekly(index: number, patch: Partial<WeeklyFood>) {
    setSchedule(prev => {
      if (!prev) return prev
      const next = [...prev.weeklyFoods]
      next[index] = { ...next[index], ...patch }
      return { ...prev, weeklyFoods: next }
    })
  }

  function replaceWeekly(index: number, food: WeeklyFood) {
    setSchedule(prev => {
      if (!prev) return prev
      const next = [...prev.weeklyFoods]
      next[index] = food
      return { ...prev, weeklyFoods: next }
    })
  }

  function updateTreatmentWeek(foodIndex: number, weekIndex: number, patch: Partial<TreatmentWeek>) {
    setSchedule(prev => {
      if (!prev) return prev
      const foods = [...prev.treatmentFoods]
      const weeks = [...foods[foodIndex].weeks]
      weeks[weekIndex] = { ...weeks[weekIndex], ...patch }
      foods[foodIndex] = { ...foods[foodIndex], weeks }
      return { ...prev, treatmentFoods: foods }
    })
  }

  function addTreatmentWeek(foodIndex: number) {
    setSchedule(prev => {
      if (!prev) return prev
      const foods = [...prev.treatmentFoods]
      const weeks = foods[foodIndex].weeks
      const lastWeek = weeks.length > 0 ? weeks[weeks.length - 1] : { week: 0, dose: 0, unit: "mg", isFinal: false }
      foods[foodIndex] = { ...foods[foodIndex], weeks: [...weeks, { ...lastWeek, week: lastWeek.week + 1 }] }
      return { ...prev, treatmentFoods: foods }
    })
  }

  function removeTreatmentWeek(foodIndex: number, weekIndex: number) {
    setSchedule(prev => {
      if (!prev) return prev
      const foods = [...prev.treatmentFoods]
      foods[foodIndex] = { ...foods[foodIndex], weeks: foods[foodIndex].weeks.filter((_, i) => i !== weekIndex) }
      return { ...prev, treatmentFoods: foods }
    })
  }

  function updateRecommended(index: number, patch: Partial<RecommendedFood>) {
    setSchedule(prev => {
      if (!prev) return prev
      const next = [...(prev.recommendedFoods ?? [])]
      next[index] = { ...next[index], ...patch }
      return { ...prev, recommendedFoods: next }
    })
  }

  function handleAdd() {
    if (!schedule) return
    const r = addToSchedule(schedule, addInput, { allowTreatment: !onboarded })
    if (!r.ok) { setAddError(r.error); setAddedName(null); return }
    setSchedule(r.schedule)
    setAddError(null)
    setAddedName(addInput.name.trim())
    setAddInput({ ...emptyAdd, kind: addInput.kind })
  }

  /** Saves the schedule. Returns null on success, or the error text. */
  async function persist(): Promise<string | null> {
    if (!schedule) return null
    // Task 71 C: a medication needs a name and a dose, and names stay unique.
    const foodNames = [...schedule.maintenanceFoods, ...schedule.weeklyFoods, ...schedule.treatmentFoods, ...(schedule.recommendedFoods ?? [])].map(f => f.name)
    const problem = medicationsProblem(schedule.medications ?? [], foodNames)
    if (problem) { setSaveError(problem); return problem }
    // Task 72: a note, not a block, when a medication checked today changes name or times per day.
    if (editsNeedingNote(savedMeds, keptRows, schedule.medications ?? [], checkedToday, getMedicationSessions).length > 0 && !(await askCheckedNote())) return NOTE_CANCELLED_TEXT
    setSaving(true)
    setSaveError(null)
    try {
      await saveSchedule(schedule)
      setSavedSchedule(snapshot(schedule))
      setSavedMeds(schedule.medications ?? [])
      setKeptRows(allRows(schedule.medications ?? []))
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
      return null
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed — please try again"
      setSaveError(message)
      return message
    } finally {
      setSaving(false)
    }
  }

  async function handleSave() {
    if (!schedule) return
    const error = await persist()
    if (!error && setupMode) router.replace("/onboarding")
  }

  // Task 66: prompt before leaving with unsaved edits.
  const { requestLeave, sheet: unsavedSheet } = useUnsavedChangesGuard({
    dirty: isDirty(savedSchedule, schedule),
    save: persist,
  })

  if (!schedule) return null

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--color-bg)" }}>
      <header
        className="px-4 pb-4 flex items-center justify-between"
        style={{ background: "var(--color-primary)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.25rem)" }}
      >
        <button onClick={() => requestLeave(() => router.back())} className="text-white" aria-label="Back" style={{ minHeight: 44 }}>{setupMode ? "‹ Back" : "‹ Settings"}</button>
        <h1 className="text-base font-semibold text-white">{setupMode ? "Your foods" : "Edit foods & doses"}</h1>
        <button onClick={handleSave} disabled={saving} className="text-white font-semibold disabled:opacity-50" style={{ minHeight: 44 }}>
          {saving ? "Saving…" : saved ? "Saved" : setupMode ? "Continue" : "Save"}
        </button>
      </header>

      <div className="flex-1 px-4 pt-4 pb-24 flex flex-col gap-5">
        {saveError && <p className="text-sm" style={{ color: "#dc2626" }}>{saveError}</p>}

        {setupMode && (
          <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>
            Add each food and medication from your plan, then tap Continue. You can change them later in Settings.
          </p>
        )}

        {/* D9: add a food or medication by hand */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Add a food or medication</p>
          <div className="bg-white rounded-xl p-4 flex flex-col gap-3" style={{ border: "0.5px solid var(--color-primary-border)" }}>
            <label className="flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
              Type
              <select
                value={addInput.kind}
                onChange={e => { setAddInput({ ...addInput, kind: e.target.value as AddKind }); setAddError(null) }}
                className="w-full px-3 py-2 rounded-lg bg-white"
                style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
              >
                <option value="daily">Daily maintenance food</option>
                <option value="weekly">Non-daily maintenance food</option>
                {!onboarded && <option value="treatment">Treatment food (week 1 dose)</option>}
                <option value="medication">Daily medication</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
              Name
              <input
                type="text"
                value={addInput.name}
                onChange={e => setAddInput({ ...addInput, name: e.target.value })}
                placeholder={addInput.kind === "medication" ? "e.g. Cetirizine" : "e.g. Peanut butter"}
                autoComplete="off"
                className="w-full px-3 py-2 rounded-lg"
                style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
              />
            </label>
            <div className="flex gap-3">
              <label className="flex-1 flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
                Dose
                <input
                  type="text"
                  inputMode="decimal"
                  value={addInput.dose}
                  onChange={e => setAddInput({ ...addInput, dose: e.target.value })}
                  placeholder="1"
                  className="w-full px-3 py-2 rounded-lg"
                  style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
                />
              </label>
              <label className="flex-1 flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
                Unit
                <input
                  type="text"
                  value={addInput.unit}
                  onChange={e => setAddInput({ ...addInput, unit: e.target.value })}
                  placeholder={addInput.kind === "medication" || addInput.kind === "treatment" ? "mg" : "tsp"}
                  autoComplete="off"
                  className="w-full px-3 py-2 rounded-lg"
                  style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
                />
              </label>
            </div>
            {addInput.kind === "weekly" && (
              <label className="flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
                Times per week
                <input
                  type="text"
                  inputMode="numeric"
                  value={addInput.timesPerWeek}
                  onChange={e => setAddInput({ ...addInput, timesPerWeek: e.target.value })}
                  placeholder="1"
                  className="w-full px-3 py-2 rounded-lg"
                  style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
                />
              </label>
            )}
            {addInput.kind === "medication" && (
              <label className="flex flex-col gap-1 text-sm" style={{ color: "var(--color-text-primary)" }}>
                {MED_TIMES_LABEL}
                {/* Task 71: a fixed choice, saved and shown back exactly as picked. */}
                <select
                  value={timesForFrequency(addInput.frequency ?? "")}
                  onChange={e => setAddInput({ ...addInput, frequency: frequencyForTimes(e.target.value as MedTimes) })}
                  className="w-full px-3 py-2 rounded-lg bg-white"
                  style={{ border: "0.5px solid var(--color-primary-border)", minHeight: 44 }}
                >
                  {MED_TIMES_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </label>
            )}
            {addError && <p className="text-sm" role="alert" style={{ color: "#dc2626" }}>{addError}</p>}
            {addedName && !addError && (
              <p className="text-sm" role="status" style={{ color: "var(--color-text-primary)" }}>
                Added {addedName}. Tap {setupMode ? "Continue" : "Save"} to keep it.
              </p>
            )}
            <button
              type="button"
              onClick={handleAdd}
              className="w-full py-3 rounded-xl text-base font-semibold text-white"
              style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
            >
              Add
            </button>
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Maintenance foods</p>
          <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
            {schedule.maintenanceFoods.map((food, i) => (
              <div key={food.name}>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                  <div className="flex items-center gap-1">
                    <NumberField value={food.dose} onChange={v => updateMaintenance(i, { dose: v })} />
                    <TextField value={food.unit} onChange={v => updateMaintenance(i, { unit: v })} width={44} />
                  </div>
                </div>
                {i < schedule.maintenanceFoods.length - 1 && <RowDivider />}
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Non-daily foods</p>
          <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
            {schedule.weeklyFoods.map((food, i) => (
              <div key={food.name}>
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                  <div className="flex items-center gap-1">
                    <NumberField value={food.dose} onChange={v => updateWeekly(i, { dose: v })} />
                    <TextField value={food.unit} onChange={v => updateWeekly(i, { unit: v })} width={44} />
                  </div>
                </div>
                <div className="flex items-center justify-between px-4 pb-3">
                  <span className="text-xs" style={{ color: "var(--color-text-secondary)" }}>Times per week</span>
                  <TimesPerWeekField name={food.name} value={weeklyTarget(food)} onChange={v => replaceWeekly(i, setWeeklyTarget(food, v))} />
                </div>
                {cadenceReviewText(food) && (
                  <div className="flex items-center justify-between gap-2 px-4 pb-3">
                    <span className="text-xs font-semibold" style={{ color: "var(--color-text-primary)" }}>⚠ {cadenceReviewText(food)}</span>
                    <button
                      type="button"
                      onClick={() => replaceWeekly(i, confirmCadence(food))}
                      className="text-xs font-semibold min-h-[44px] px-2 flex-shrink-0"
                      style={{ color: "var(--color-primary-mid)" }}
                    >
                      Looks right
                    </button>
                  </div>
                )}
                {i < schedule.weeklyFoods.length - 1 && <RowDivider />}
              </div>
            ))}
          </div>
        </div>

        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Treatment foods</p>
          <div className="flex flex-col gap-3">
            {schedule.treatmentFoods.map((food, fi) => (
              <div key={food.name} className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
                <div className="px-4 py-2">
                  <span className="text-sm font-medium" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                </div>
                {food.weeks.map((week, wi) => (
                  <div key={week.week}>
                    <RowDivider />
                    <div className="flex items-center justify-between px-4 py-3">
                      <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Week {week.week}</span>
                      <div className="flex items-center gap-1">
                        <NumberField value={week.dose} onChange={v => updateTreatmentWeek(fi, wi, { dose: v })} />
                        <TextField value={week.unit} onChange={v => updateTreatmentWeek(fi, wi, { unit: v })} width={44} />
                        <button onClick={() => removeTreatmentWeek(fi, wi)} className="text-sm ml-2" style={{ color: "#dc2626" }}>✕</button>
                      </div>
                    </div>
                  </div>
                ))}
                <RowDivider />
                <button onClick={() => addTreatmentWeek(fi)} className="w-full text-sm py-3" style={{ color: "var(--color-primary-mid)" }}>
                  + Add week
                </button>
              </div>
            ))}
          </div>
        </div>

        {(schedule.recommendedFoods?.length ?? 0) > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Recommended foods</p>
            <div className="bg-white rounded-xl overflow-hidden" style={{ border: "0.5px solid var(--color-primary-border)" }}>
              {(schedule.recommendedFoods ?? []).map((food, i) => (
                <div key={food.name}>
                  <div className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>{food.name}</span>
                    <div className="flex items-center gap-1">
                      <NumberField value={food.dose} onChange={v => updateRecommended(i, { dose: v })} />
                      <TextField value={food.unit} onChange={v => updateRecommended(i, { unit: v })} width={44} />
                      <TextField value={food.frequencyPerWeek} onChange={v => updateRecommended(i, { frequencyPerWeek: v })} width={44} />
                    </div>
                  </div>
                  {i < (schedule.recommendedFoods ?? []).length - 1 && <RowDivider />}
                </div>
              ))}
            </div>
          </div>
        )}

        {(schedule.medications?.length ?? 0) > 0 && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>Medications</p>
            {/* Task 71 C: every field, including times per day, and Delete. */}
            <MedicationRows
              medications={schedule.medications ?? []}
              onChange={meds => setSchedule(prev => (prev ? { ...prev, medications: meds } : prev))}
              checkedTodayAt={i => keptRows[i] !== undefined && medCheckedToday(savedMeds[keptRows[i]], checkedToday)}
              onDelete={i => setKeptRows(rows => rows.filter((_, j) => j !== i))}
            />
          </div>
        )}
      </div>
      {unsavedSheet}
      {checkedNoteSheet}
    </div>
  )
}
