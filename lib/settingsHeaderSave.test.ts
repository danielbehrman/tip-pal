import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8")
const settings = read("app", "settings", "page.tsx")
const editFoods = read("app", "edit-foods", "page.tsx")
const header = (src: string) => {
  const start = src.indexOf("<header")
  return src.slice(start, src.indexOf("</header>", start))
}

describe("Task 69: Settings Save is in the header, as on Edit Foods", () => {
  it("the header holds the Save button, with Edit Foods' style and labels", () => {
    const h = header(settings)
    expect(h).toContain('className="px-4 pb-4 flex items-center justify-between"')
    expect(h).toContain('<h1 className="text-xl font-semibold text-white">Settings</h1>')
    expect(h).toContain('<button onClick={() => { saveOtherFields() }} disabled={saving} className="text-white font-semibold disabled:opacity-50" style={{ minHeight: 44 }}>')
    expect(h).toContain('{saving ? "Saving…" : saved ? "Saved" : "Save"}')
    // Same look as the Edit Foods header button.
    expect(header(editFoods)).toContain('className="text-white font-semibold disabled:opacity-50" style={{ minHeight: 44 }}')
  })
  it("the bottom Save button is gone; the header is the only Save", () => {
    expect(settings).not.toContain("{/* Save */}")
    expect(settings).not.toContain("Saved ✓")
    expect(settings.match(/onClick=\{\(\) => \{ saveOtherFields\(\) \}\}/g)).toHaveLength(1)
    expect(settings.indexOf("saveOtherFields() }}")).toBeLessThan(settings.indexOf("</header>"))
  })
  it("a failed save shows at the top, right under the header", () => {
    const afterHeader = settings.slice(settings.indexOf("</header>"))
    expect(afterHeader.indexOf("{saveError && (")).toBeLessThan(afterHeader.indexOf("{/* Child */}"))
    expect(settings.match(/\{saveError && \(/g)).toHaveLength(1)
  })
  it("saving still saves the same fields, refreshes the saved values and reports errors", () => {
    const body = settings.slice(settings.indexOf("async function saveOtherFields"), settings.indexOf("// Task 66: prompt before leaving"))
    for (const call of ["await saveChildName(childName.trim())", "await saveAppointmentDate(appointmentDate || null)", "await saveVisitNumber(visitNumber.trim() || null)", "await saveNotificationSettings(morningReminder, eveningReminder, timezone)", "setSavedFields(snapshot(editedFields))", "setSaved(true)", "return null", "setSaveError(message)", "return message"]) {
      expect(body, call).toContain(call)
    }
  })
  it("the unsaved-changes prompt still uses the same save and the same fields", () => {
    expect(settings).toMatch(/dirty: isDirty\(savedFields, editedFields\),\s*save: saveOtherFields,/)
    expect(settings).toContain("{unsavedSheet}")
  })
})
