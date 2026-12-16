import { describe, it, expect, vi } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { createLeaveController, inAppDestination, isDirty, SHEET_CLOSED, snapshot, type LeaveSheetState } from "./unsavedChanges"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")

function setup(opts: { dirty: boolean; save?: () => Promise<string | null> }) {
  const sheets: LeaveSheetState[] = []
  const go = vi.fn()
  const save = vi.fn(opts.save ?? (async () => null))
  const c = createLeaveController({ isDirty: () => opts.dirty, save, setSheet: s => sheets.push(s) })
  return { c, go, save, sheets, last: () => sheets[sheets.length - 1] }
}

describe("Task 66: dirty detection", () => {
  const saved = snapshot({ childName: "", appointmentDate: "2027-01-10", visitNumber: "12", morningReminder: "08:00", eveningReminder: "18:00" })
  it("unchanged values are not edited, whatever the key order", () => {
    expect(isDirty(saved, { eveningReminder: "18:00", morningReminder: "08:00", visitNumber: "12", appointmentDate: "2027-01-10", childName: "" })).toBe(false)
  })
  it("any changed field is edited; changing it back is not", () => {
    expect(isDirty(saved, { childName: "A", appointmentDate: "2027-01-10", visitNumber: "12", morningReminder: "08:00", eveningReminder: "18:00" })).toBe(true)
    expect(isDirty(saved, { childName: "", appointmentDate: "", visitNumber: "12", morningReminder: "08:00", eveningReminder: "18:00" })).toBe(true)
    expect(isDirty(saved, { childName: "", appointmentDate: "2027-01-10", visitNumber: "12", morningReminder: "08:00", eveningReminder: "18:00" })).toBe(false)
  })
  it("nested schedules compare by value (Edit Foods)", () => {
    const s = { maintenanceFoods: [{ name: "Peanut", dose: 1, unit: "tsp" }], weeklyFoods: [] }
    const base = snapshot(s)
    expect(isDirty(base, JSON.parse(JSON.stringify(s)))).toBe(false)
    expect(isDirty(base, { ...s, maintenanceFoods: [{ name: "Peanut", dose: 2, unit: "tsp" }] })).toBe(true)
  })
  it("nothing loaded yet is never edited", () => {
    expect(isDirty(null, { childName: "A" })).toBe(false)
  })
})

describe("Task 66: the prompt", () => {
  it("nothing edited: leaves at once and never shows the sheet", () => {
    const t = setup({ dirty: false })
    expect(t.c.request(t.go)).toBe("left")
    expect(t.go).toHaveBeenCalledTimes(1)
    expect(t.sheets).toEqual([])
    expect(t.save).not.toHaveBeenCalled()
  })
  it("edited: shows the sheet and does not leave yet", () => {
    const t = setup({ dirty: true })
    expect(t.c.request(t.go)).toBe("prompted")
    expect(t.go).not.toHaveBeenCalled()
    expect(t.last()).toEqual({ open: true, busy: false, error: null })
  })
  it("Save saves, then leaves", async () => {
    const order: string[] = []
    const t = setup({ dirty: true, save: async () => { order.push("save"); return null } })
    t.go.mockImplementation(() => order.push("leave"))
    t.c.request(t.go)
    await t.c.choose("save")
    expect(order).toEqual(["save", "leave"])
    expect(t.sheets).toContainEqual({ open: true, busy: true, error: null })
    expect(t.last()).toEqual(SHEET_CLOSED)
  })
  it("a failed save stays on the screen and shows the error", async () => {
    const t = setup({ dirty: true, save: async () => "Save failed — please try again" })
    t.c.request(t.go)
    await t.c.choose("save")
    expect(t.go).not.toHaveBeenCalled()
    expect(t.last()).toEqual({ open: true, busy: false, error: "Save failed — please try again" })
  })
  it("a save that throws also stays, with its message", async () => {
    const t = setup({ dirty: true, save: async () => { throw new Error("Network down") } })
    t.c.request(t.go)
    await t.c.choose("save")
    expect(t.go).not.toHaveBeenCalled()
    expect(t.last()).toEqual({ open: true, busy: false, error: "Network down" })
  })
  it("Discard leaves without saving", async () => {
    const t = setup({ dirty: true })
    t.c.request(t.go)
    await t.c.choose("discard")
    expect(t.save).not.toHaveBeenCalled()
    expect(t.go).toHaveBeenCalledTimes(1)
    expect(t.last()).toEqual(SHEET_CLOSED)
  })
  it("Keep editing closes the sheet and stays", async () => {
    const t = setup({ dirty: true })
    t.c.request(t.go)
    await t.c.choose("keep")
    expect(t.save).not.toHaveBeenCalled()
    expect(t.go).not.toHaveBeenCalled()
    expect(t.last()).toEqual(SHEET_CLOSED)
  })
})

describe("Task 66: which link clicks count as leaving", () => {
  const here = { origin: "https://tippal.behrman.dev", pathname: "/settings", search: "" }
  const click = { button: 0 }
  it("in-app links (bottom nav, Settings rows) do", () => {
    expect(inAppDestination({ href: "https://tippal.behrman.dev/daily" }, click, here)).toBe("/daily")
    expect(inAppDestination({ href: "/edit-foods" }, click, here)).toBe("/edit-foods")
    expect(inAppDestination({ href: "capacitor://localhost/privacy/" }, click, { ...here, origin: "capacitor://localhost" })).toBe("/privacy/")
  })
  it("the same page, other sites, new tabs, downloads and modified clicks do not", () => {
    expect(inAppDestination({ href: "/settings/" }, click, here)).toBeNull()
    expect(inAppDestination({ href: "https://example.com/" }, click, here)).toBeNull()
    expect(inAppDestination({ href: "tippal://signin" }, click, here)).toBeNull()
    expect(inAppDestination({ href: "/daily", target: "_blank" }, click, here)).toBeNull()
    expect(inAppDestination({ href: "/daily", hasDownload: true }, click, here)).toBeNull()
    expect(inAppDestination({ href: "/daily" }, { button: 0, metaKey: true }, here)).toBeNull()
    expect(inAppDestination({ href: "/daily" }, { button: 1 }, here)).toBeNull()
  })
})

describe("Task 66: wired on Settings, Edit Foods and Reaction Ramp (edit)", () => {
  const guard = read("components", "UnsavedChanges.tsx")
  it("the sheet: Save changes?, Save, Discard, Keep editing, 16px text, 44px targets, existing sheet look", () => {
    for (const t of ['UNSAVED_TITLE = "Save changes?"', 'UNSAVED_SAVE = "Save"', 'UNSAVED_DISCARD = "Discard"', 'UNSAVED_KEEP = "Keep editing"']) expect(guard).toContain(t)
    expect(guard).toContain('const button = "w-full min-h-[44px] py-3 rounded-xl text-base font-semibold disabled:opacity-50"')
    expect(guard).toContain('className="fixed inset-0 z-[80] flex items-end"')
    expect(guard).toContain("createPortal(")
  })
  it("in-app links are caught before Next handles them; tab close and reload warn on the web only", () => {
    expect(guard).toContain('window.addEventListener("click", onClick, true)')
    expect(guard).toMatch(/if \(!dirty \|\| isNative\(\)\) return\s*function onBeforeUnload/)
    expect(guard).toMatch(/if \(!dirty\) return\s*function onClick/)
  })
  it("Settings: the Save-button fields, saved values refreshed after a save, sign-out asks too", () => {
    const s = read("app", "settings", "page.tsx")
    expect(s).toContain("const editedFields: SettingsSaveFields = { childName, appointmentDate, visitNumber, morningReminder, eveningReminder, medications }") // Task 71
    expect(s).toMatch(/dirty: isDirty\(savedFields, editedFields\),\s*save: saveOtherFields,/)
    expect(s).toContain("setSavedFields(snapshot(editedFields))")
    expect(s).toMatch(/function handleSignOut\(\) \{\s*requestLeave\(/)
    expect(s).toContain("{unsavedSheet}")
    expect(s.indexOf("useUnsavedChangesGuard({")).toBeLessThan(s.indexOf("if (loading) return null"))
  })
  it("Edit Foods: the schedule, the back button asks, saved values refreshed after a save", () => {
    const s = read("app", "edit-foods", "page.tsx")
    expect(s).toMatch(/dirty: isDirty\(savedSchedule, schedule\),\s*save: persist,/)
    expect(s).toContain("onClick={() => requestLeave(() => router.back())}")
    expect(s).toContain("setSavedSchedule(snapshot(schedule))")
    expect(s).toContain("{unsavedSheet}")
  })
  it("Reaction Ramp: edit mode only, not after success, Save keeps the treatment-step rule", () => {
    const s = read("app", "reaction-ramp", "page.tsx")
    expect(s).toMatch(/dirty: isEditMode && view !== "success" && isDirty\(savedDrafts,/)
    expect(s).toContain('save: async () => (treatmentStepValid ? handleConfirm() : "Include at least one treatment food before saving."),')
    expect(s).toContain("{unsavedSheet}")
  })
})
