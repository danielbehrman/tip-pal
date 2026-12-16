import { describe, it, expect, vi } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { renderToStaticMarkup } from "react-dom/server"
import { createElement } from "react"
import { SETTINGS_SAVE_FIELDS, SETTINGS_SAVE_ON_CHANGE, type SettingsSaveFields } from "./settingsFields"
import { createLeaveController, inAppDestination, isDirty, snapshot, type LeaveSheetState } from "./unsavedChanges"
import { deleteMedicationText, medicationsProblem, removeMedicationAt, updateMedicationAt } from "./medicationEdit"
import { MED_TIMES_OPTIONS } from "./medicationTimes"
import MedicationRows from "../components/MedicationRows"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")
const settings = read("app", "settings", "page.tsx")
const editFoods = read("app", "edit-foods", "page.tsx")
const saveBody = settings.slice(settings.indexOf("async function saveOtherFields"), settings.indexOf("// Task 66: prompt before leaving"))

const SAVED: SettingsSaveFields = {
  childName: "",
  appointmentDate: "2026-12-20",
  visitNumber: "12",
  morningReminder: "08:00",
  eveningReminder: "18:00",
  medications: [{ name: "Cetirizine", dose: "5", unit: "mg", frequency: "once daily" }],
}
const EDITS: Record<keyof SettingsSaveFields, Partial<SettingsSaveFields>> = {
  childName: { childName: "A" },
  appointmentDate: { appointmentDate: "2027-01-10" },
  visitNumber: { visitNumber: "13" },
  morningReminder: { morningReminder: "07:30" },
  eveningReminder: { eveningReminder: "19:00" },
  medications: { medications: [{ name: "Cetirizine", dose: "5", unit: "mg", frequency: "twice daily" }] },
}

// The bottom nav's links, read from the component.
const navHrefs = [...read("components", "BottomNav.tsx").matchAll(/href: "(\/[a-z]+)"/g)].map(m => m[1])
const PLACES = [
  { name: "web", here: { origin: "https://tippal.behrman.dev", pathname: "/settings", search: "" }, base: "https://tippal.behrman.dev" },
  { name: "iPhone app", here: { origin: "capacitor://localhost", pathname: "/settings/", search: "" }, base: "capacitor://localhost" },
]

/** An edit followed by a bottom nav tap, through the same pieces Settings uses. */
function tapNav(current: SettingsSaveFields, href: string, place: (typeof PLACES)[number]) {
  let sheet: LeaveSheetState = { open: false, busy: false, error: null }
  const go = vi.fn()
  const controller = createLeaveController({
    isDirty: () => isDirty(snapshot(SAVED), current),
    save: async () => null,
    setSheet: s => { sheet = s },
  })
  const dest = inAppDestination({ href: place.base + href + (place.name === "web" ? "" : "/") }, { button: 0 }, place.here)
  expect(dest).not.toBeNull()
  controller.request(go)
  return { sheet, go }
}

describe("Task 71 B: the fields that need Save are exactly the tracked fields", () => {
  it("bottom nav has Today, History, Rec. Foods and Settings", () => {
    expect(navHrefs).toEqual(["/daily", "/history", "/foods", "/settings"])
  })
  it("Settings tracks every field its Save stores, including medications", () => {
    expect(SETTINGS_SAVE_FIELDS).toEqual(["childName", "appointmentDate", "visitNumber", "morningReminder", "eveningReminder", "medications"])
    const line = settings.match(/const editedFields: SettingsSaveFields = \{ ([^}]+) \}/)![1]
    expect(line.split(", ")).toEqual([...SETTINGS_SAVE_FIELDS])
    expect(settings).toContain("} satisfies SettingsSaveFields))") // the loaded values use the same shape
  })
  it("Save stores each tracked field", () => {
    for (const call of ["saveChildName(", "saveAppointmentDate(", "saveVisitNumber(", "saveNotificationSettings(morningReminder, eveningReminder", "saveSchedule(next)"]) expect(saveBody).toContain(call)
  })
  it("controls that save on change are not tracked and each has its own save", () => {
    const tracked = settings.match(/const editedFields: SettingsSaveFields = \{ ([^}]+) \}/)![1]
    for (const [label, handlers] of Object.entries(SETTINGS_SAVE_ON_CHANGE)) {
      for (const h of handlers.split(" / ")) {
        const body = settings.slice(settings.indexOf(`async function ${h}(`), settings.indexOf("\n  }\n", settings.indexOf(`async function ${h}(`)))
        expect(body, label).toMatch(/await (save|upload|remove|delete)[A-Za-z]*\(/)
      }
    }
    for (const notTracked of ["childPhotoUrl", "fliesToAppointments", "foodProgress", "foodGroups", "activeRamp", "pushSubscribed"]) expect(tracked).not.toContain(notTracked)
  })
})

describe("Task 71 B: an edit to any Save field, then a bottom nav tap, shows Save, Discard and Keep editing", () => {
  for (const place of PLACES) {
    for (const field of SETTINGS_SAVE_FIELDS) {
      for (const href of navHrefs.filter(h => h !== "/settings")) {
        it(`${place.name}: ${field}, tap ${href}`, () => {
          const { sheet, go } = tapNav({ ...SAVED, ...EDITS[field] }, href, place)
          expect(sheet).toEqual({ open: true, busy: false, error: null })
          expect(go).not.toHaveBeenCalled()
        })
      }
    }
    it(`${place.name}: no edit, no sheet, the tap just goes`, () => {
      for (const href of navHrefs.filter(h => h !== "/settings")) {
        const { sheet, go } = tapNav({ ...SAVED, medications: SAVED.medications.map(m => ({ ...m })) }, href, place)
        expect(sheet.open).toBe(false)
        expect(go).toHaveBeenCalledTimes(1)
      }
    })
    it(`${place.name}: tapping Settings itself is not a navigation`, () => {
      expect(inAppDestination({ href: place.base + "/settings" + (place.name === "web" ? "" : "/") }, { button: 0 }, place.here)).toBeNull()
    })
  }
  it("an edit changed back to the saved value is no longer an edit", () => {
    expect(isDirty(snapshot(SAVED), { ...SAVED, visitNumber: "12" })).toBe(false)
  })
})

describe("Task 71 C: edit and delete a medication", () => {
  const meds = [
    { name: "Cetirizine", dose: "5", unit: "mg", frequency: "once daily" },
    { name: "Flovent", dose: "44", unit: "mcg", frequency: "twice daily" },
  ]
  it("every field can change", () => {
    expect(updateMedicationAt(meds, 0, { name: "Zyrtec", dose: "2.5", unit: "ml", frequency: "twice daily" })[0]).toEqual({ name: "Zyrtec", dose: "2.5", unit: "ml", frequency: "twice daily" })
    expect(updateMedicationAt(meds, 0, { dose: "10" })[1]).toBe(meds[1])
  })
  it("delete removes only that medication", () => {
    expect(removeMedicationAt(meds, 0)).toEqual([meds[1]])
  })
  it("the confirmation text", () => {
    expect(deleteMedicationText("Cetirizine")).toBe("Delete Cetirizine? This removes it from your schedule.")
  })
  it("a medication needs a name and a dose, and names stay unique across the plan", () => {
    expect(medicationsProblem(meds, ["Peanut"])).toBeNull()
    expect(medicationsProblem([{ ...meds[0], name: " " }])).toBe("Enter a name for each medication.")
    expect(medicationsProblem([{ ...meds[0], dose: "" }])).toBe("Enter a dose for Cetirizine.")
    expect(medicationsProblem([meds[0], { ...meds[1], name: "cetirizine" }])).toBe("cetirizine is already in your plan.")
    expect(medicationsProblem(meds, ["Flovent"])).toBe("Flovent is already in your plan.")
  })
  it("the rows show name, dose, unit, the three times per day values and Delete, at 16px and 44px", () => {
    const html = renderToStaticMarkup(createElement(MedicationRows, { medications: meds, onChange: () => {} }))
    for (const t of ['aria-label="Medication name"', 'value="Cetirizine"', 'aria-label="Dose for Cetirizine"', 'aria-label="Unit for Flovent"', "Times per day", ">Delete<"]) expect(html).toContain(t)
    for (const o of MED_TIMES_OPTIONS) expect(html).toContain(o.label)
    expect(html.match(/<option value="both" selected="">/g)).toHaveLength(1)
    expect(html.match(/min-height:44px/g)!.length).toBeGreaterThanOrEqual(10)
    expect(html).toContain("text-base")
  })
  it("Delete asks first, with Delete and Cancel", () => {
    const src = read("components", "MedicationRows.tsx")
    expect(src).toMatch(/onClick=\{\(\) => setDeleting\(i\)\}/)
    expect(src).toMatch(/message=\{deleteMedicationText\(medications\[deleting\]\.name\)\}\s*(detail=\{[^}]+\}\s*)?confirmLabel="Delete"/)
    expect(src).toContain("onConfirm={() => { onChange(removeMedicationAt(medications, deleting)); onDelete?.(deleting); setDeleting(null) }}") // Task 72 adds onDelete
  })
  it("on Settings: listed with every field and Delete, stored by Save, tracked by the prompt", () => {
    expect(settings).toMatch(/<MedicationRows\s+medications=\{medications\}\s+onChange=\{setMedications\}/)
    expect(saveBody.indexOf("medicationsProblem(medications, foodNames)")).toBeLessThan(saveBody.indexOf("setSaving(true)"))
    expect(saveBody).toMatch(/const current = await fetchSchedule\(\)\s*if \(current && snapshot\(current\.medications \?\? \[\]\) !== snapshot\(medications\)\) \{\s*const next = \{ \.\.\.current, medications \}/)
  })
  it("on Edit Foods: the same rows, checked before saving", () => {
    expect(editFoods).toMatch(/<MedicationRows\s+medications=\{schedule\.medications \?\? \[\]\}/)
    const persist = editFoods.slice(editFoods.indexOf("async function persist"), editFoods.indexOf("async function handleSave"))
    expect(persist.indexOf("medicationsProblem(")).toBeLessThan(persist.indexOf("await saveSchedule(schedule)"))
  })
  it("editing or deleting never touches dose history or reminders", () => {
    for (const src of [saveBody, read("components", "MedicationRows.tsx"), read("lib", "medicationEdit.ts")]) {
      expect(src).not.toMatch(/dose_log|saveDoseState|DoseLog|send-reminders|saveFoodProgress/)
    }
  })
})
