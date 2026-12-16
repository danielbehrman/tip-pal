import { describe, it, expect, vi } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { SETTINGS_SAVE_FIELDS, SETTINGS_SAVE_ON_CHANGE, type SettingsSaveFields } from "./settingsFields"
import { createLeaveController, inAppDestination, isDirty, snapshot, type LeaveSheetState } from "./unsavedChanges"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")
const settings = read("app", "settings", "page.tsx")
const saveBody = settings.slice(settings.indexOf("async function saveOtherFields"), settings.indexOf("// Task 66: prompt before leaving"))

const SAVED: SettingsSaveFields = {
  childName: "",
  appointmentDate: "2026-12-20",
  visitNumber: "12",
  morningReminder: "08:00",
  eveningReminder: "18:00",
}
const EDITS: Record<keyof SettingsSaveFields, Partial<SettingsSaveFields>> = {
  childName: { childName: "A" },
  appointmentDate: { appointmentDate: "2027-01-10" },
  visitNumber: { visitNumber: "13" },
  morningReminder: { morningReminder: "07:30" },
  eveningReminder: { eveningReminder: "19:00" },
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
  it("Settings tracks every field its Save stores", () => {
    expect(SETTINGS_SAVE_FIELDS).toEqual(["childName", "appointmentDate", "visitNumber", "morningReminder", "eveningReminder"])
    const line = settings.match(/const editedFields: SettingsSaveFields = \{ ([^}]+) \}/)![1]
    expect(line.split(", ")).toEqual([...SETTINGS_SAVE_FIELDS])
    expect(settings).toContain("} satisfies SettingsSaveFields))") // the loaded values use the same shape
  })
  it("Save stores each tracked field", () => {
    for (const call of ["saveChildName(", "saveAppointmentDate(", "saveVisitNumber(", "saveNotificationSettings(morningReminder, eveningReminder"]) expect(saveBody).toContain(call)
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
        const { sheet, go } = tapNav({ ...SAVED }, href, place)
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

