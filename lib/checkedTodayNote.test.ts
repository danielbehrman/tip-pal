import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { getMedicationSessions } from "./schedule"
import { CHECKED_TODAY_NOTE, NOTE_CANCELLED_TEXT, allRows, editsNeedingNote, medCheckedToday, removeMedicationAt, updateMedicationAt } from "./medicationEdit"
import { withTimes } from "./medicationTimes"
import { createLeaveController, type LeaveSheetState } from "./unsavedChanges"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")

const saved = [
  { name: "Cetirizine", dose: "5", unit: "mg", frequency: "once daily" },
  { name: "Flovent", dose: "44", unit: "mcg", frequency: "twice daily" },
]
const checked = { "morning-med-Cetirizine": true } // Cetirizine checked today, Flovent not
const note = (current: typeof saved, kept = allRows(saved), c: Record<string, boolean> = checked) =>
  editsNeedingNote(saved, kept, current, c, getMedicationSessions)

describe("Task 72: the note text", () => {
  it("is exactly the agreed text", () => {
    expect(CHECKED_TODAY_NOTE).toBe("You already checked this one today. Changing its name or times per day means today's check marks no longer count, so it may look not given.")
  })
})

describe("Task 72: which medications count as checked today", () => {
  it("a morning or an evening check counts; no check, or a false one, does not", () => {
    expect(medCheckedToday(saved[0], checked)).toBe(true)
    expect(medCheckedToday(saved[1], { "evening-med-Flovent": true })).toBe(true)
    expect(medCheckedToday(saved[1], checked)).toBe(false)
    expect(medCheckedToday(saved[0], { "morning-med-Cetirizine": false })).toBe(false)
    expect(medCheckedToday(saved[0], { "morning-Cetirizine": true })).toBe(false) // a food key is not a medication check
  })
})

describe("Task 72: saving an edit", () => {
  it("rename of a medication checked today shows the note", () => {
    expect(note(updateMedicationAt(saved, 0, { name: "Zyrtec" }))).toEqual(["Cetirizine"])
  })
  it("new times per day on a medication checked today shows the note", () => {
    expect(note(saved.map((m, i) => (i === 0 ? withTimes(m, "both") : m)))).toEqual(["Cetirizine"])
    expect(note(saved.map((m, i) => (i === 0 ? withTimes(m, "evening") : m)))).toEqual(["Cetirizine"])
  })
  it("dose or unit only does not", () => {
    expect(note(updateMedicationAt(saved, 0, { dose: "10", unit: "ml" }))).toEqual([])
  })
  it("a wording change that keeps the same times per day does not", () => {
    expect(note(updateMedicationAt(saved, 0, { frequency: "1 per day" }))).toEqual([])
  })
  it("a medication with no check today does not, whatever changes", () => {
    expect(note(updateMedicationAt(saved, 1, { name: "Arnuity", frequency: "once daily" }))).toEqual([])
    expect(note(updateMedicationAt(saved, 0, { name: "Zyrtec" }), allRows(saved), {})).toEqual([])
  })
  it("no change does not", () => {
    expect(note(saved.map(m => ({ ...m })))).toEqual([])
  })
  it("after a delete, the remaining rows still match the right saved medication", () => {
    // Delete Cetirizine (row 0), then rename Flovent: Flovent has no check, so no note.
    const afterDelete = removeMedicationAt(saved, 0)
    const kept = allRows(saved).filter((_, j) => j !== 0)
    expect(note(updateMedicationAt(afterDelete, 0, { name: "Arnuity" }), kept)).toEqual([])
    // A deleted medication is not noted again at save (the delete confirmation showed it).
    expect(note(afterDelete, kept)).toEqual([])
  })
  it("rows added on this screen are new and never noted", () => {
    expect(note([...saved, { name: "New", dose: "1", unit: "", frequency: "twice daily" }])).toEqual([])
  })
})

describe("Task 72: the delete confirmation", () => {
  const rows = read("components", "MedicationRows.tsx")
  it("shows the note under the question only when that row is checked today", () => {
    expect(rows).toContain("detail={checkedTodayAt?.(deleting) ? CHECKED_TODAY_NOTE : undefined}")
    expect(rows).toMatch(/message=\{deleteMedicationText\(medications\[deleting\]\.name\)\}/)
  })
  it("Delete still deletes (the note never blocks) and tells the screen which row went", () => {
    expect(rows).toContain("onConfirm={() => { onChange(removeMedicationAt(medications, deleting)); onDelete?.(deleting); setDeleting(null) }}")
  })
  it("both screens say whether a row is checked today, from the saved medication it came from", () => {
    for (const src of [read("app", "settings", "page.tsx"), read("app", "edit-foods", "page.tsx")]) {
      expect(src).toContain("checkedTodayAt={i => keptRows[i] !== undefined && medCheckedToday(savedMeds[keptRows[i]], checkedToday)}")
      expect(src).toContain("onDelete={i => setKeptRows(rows => rows.filter((_, j) => j !== i))}")
    }
  })
})

describe("Task 72: the note on save, on Settings and Edit Foods", () => {
  for (const [label, file, list] of [["Settings", ["app", "settings", "page.tsx"], "medications"], ["Edit Foods", ["app", "edit-foods", "page.tsx"], "schedule.medications ?? []"]] as const) {
    const src = read(...file)
    it(`${label}: asked after the checks and before anything is saved; Save goes on, Cancel saves nothing`, () => {
      const gate = `if (editsNeedingNote(savedMeds, keptRows, ${list}, checkedToday, getMedicationSessions).length > 0 && !(await askCheckedNote())) return NOTE_CANCELLED_TEXT`
      expect(src).toContain(gate)
      expect(src.indexOf("medicationsProblem(")).toBeLessThan(src.indexOf(gate))
      expect(src.indexOf(gate)).toBeLessThan(src.indexOf("setSaving(true)", src.indexOf(gate)))
      expect(src).toContain("{checkedNoteSheet}")
    })
    it(`${label}: today's check marks come from today's dose log row, as on Today`, () => {
      expect(src).toContain("const [today] = await fetchDoseLogDaysInRange(todayDateString(), todayDateString())")
      expect(src).toContain("setCheckedToday(today?.checkedFoods ?? {})")
    })
    it(`${label}: after a save the saved list is the new one`, () => {
      expect(src).toContain(`setSavedMeds(${list})`)
      expect(src).toContain(`setKeptRows(allRows(${list}))`)
    })
  }
  it("the note sheet: the note, Save and Cancel", () => {
    const rows = read("components", "MedicationRows.tsx")
    expect(rows).toContain('<ConfirmSheet message={CHECKED_TODAY_NOTE} confirmLabel="Save" cancelLabel="Cancel" onConfirm={() => finish(true)} onCancel={() => finish(false)} />')
  })
  it("from the Save changes? prompt: Cancel on the note keeps the prompt open with 'Not saved.'; Save on the note leaves", async () => {
    for (const answer of [false, true]) {
      let sheet: LeaveSheetState = { open: false, busy: false, error: null }
      let left = false
      const c = createLeaveController({
        isDirty: () => true,
        save: async () => (answer ? null : NOTE_CANCELLED_TEXT),
        setSheet: s => { sheet = s },
      })
      c.request(() => { left = true })
      await c.choose("save")
      expect(left).toBe(answer)
      expect(sheet).toEqual(answer ? { open: false, busy: false, error: null } : { open: true, busy: false, error: "Not saved." })
    }
  })
})
