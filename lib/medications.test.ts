import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { compareMedications, defaultMedChoices, resolveMedications, medNamesMatch, medDiffers } from "./medications"
import type { Medication } from "./types"

const zyr: Medication = { name: "Zyrtec", dose: "5", unit: "mg", frequency: "once daily" }
const flo: Medication = { name: "Flovent", dose: "2", unit: "puffs", frequency: "twice daily" }
const slit: Medication = { name: "SLIT", dose: "1", unit: "pump", frequency: "once daily" }

function resolveDefault(cur: Medication[] | undefined, parsed: Medication[] | undefined) {
  const rows = compareMedications(cur, parsed)
  return resolveMedications(rows, defaultMedChoices(rows))
}

describe("bug 9: medications never change by default on Re-parse or New Cycle", () => {
  it("the new plan has no medications: the current ones are kept", () => {
    expect(resolveDefault([zyr, flo], [])).toEqual([zyr, flo])
    expect(resolveDefault([zyr, flo], undefined)).toEqual([zyr, flo])
  })
  it("a medication missing from the new plan is offered for removal, default keep", () => {
    const rows = compareMedications([zyr, flo], [zyr])
    expect(rows.find(r => r.current?.name === "Flovent")).toMatchObject({ status: "missing", defaultApply: false })
  })
  it("a changed dose is offered, default keeps the current dose", () => {
    const rows = compareMedications([zyr], [{ ...zyr, dose: "10" }])
    expect(rows[0]).toMatchObject({ status: "changed", defaultApply: false })
    expect(resolveMedications(rows, defaultMedChoices(rows))).toEqual([zyr])
  })
  it("choosing the new dose keeps the current name, so check marks still match", () => {
    const rows = compareMedications([zyr], [{ name: "zyrtec (cetirizine)", dose: "10", unit: "mg", frequency: "" }])
    expect(rows[0].status).toBe("changed")
    expect(resolveMedications(rows, { [rows[0].key]: true })).toEqual([{ name: "Zyrtec", dose: "10", unit: "mg", frequency: "once daily" }])
  })
  it("a changed frequency is a change", () => {
    expect(compareMedications([zyr], [{ ...zyr, frequency: "twice daily" }])[0].status).toBe("changed")
  })
  it("a new medication in the plan is offered, default not added when meds already exist", () => {
    const rows = compareMedications([zyr], [zyr, slit])
    expect(rows.find(r => r.parsed?.name === "SLIT")).toMatchObject({ status: "new", defaultApply: false })
    expect(resolveMedications(rows, defaultMedChoices(rows))).toEqual([zyr])
    const added = resolveMedications(rows, { ...defaultMedChoices(rows), [rows[1].key]: true })
    expect(added).toEqual([zyr, slit])
  })
  it("with no current medications, the plan's are added by default", () => {
    expect(resolveDefault([], [zyr, flo])).toEqual([zyr, flo])
    expect(resolveDefault(undefined, [zyr])).toEqual([zyr])
  })
  it("choosing remove drops only that medication", () => {
    const rows = compareMedications([zyr, flo], [zyr])
    const flovent = rows.find(r => r.current?.name === "Flovent")!
    expect(resolveMedications(rows, { [flovent.key]: true })).toEqual([zyr])
  })
  it("same medication written differently is kept, not changed", () => {
    expect(compareMedications([zyr], [{ name: "ZYRTEC", dose: "5 mg", unit: "", frequency: "Once  daily" }])[0].status).toBe("kept")
    expect(compareMedications([zyr], [{ name: "Zyrtec", dose: "5", unit: "mg", frequency: "" }])[0].status).toBe("kept")
  })
  it("name matching ignores case and brackets, and needs a whole-word prefix", () => {
    expect(medNamesMatch("Zyrtec", "zyrtec (cetirizine)")).toBe(true)
    expect(medNamesMatch("Flovent", "Flovent HFA")).toBe(true)
    expect(medNamesMatch("Zyr", "Zyrtec")).toBe(false)
    expect(medDiffers(zyr, { ...zyr, dose: "", unit: "" })).toBe(false)
  })
})

describe("bug 9: the review screen uses the resolved list", () => {
  const src = readFileSync(join(__dirname, "..", "components", "NewCycleFlow.tsx"), "utf8")
  it("Confirm saves the resolved medications, not the parse's list", () => {
    expect(src).toMatch(/medications: resolveMedications\(medRows, medChoices\)/)
    expect(src).toMatch(/archiveAndStartNewCycle\(\s*currentSchedule,\s*toSave,/)
  })
  it("the review lists medications", () => {
    expect(src).toContain("Medications")
    expect(src).toContain(MEDS_NOTE)
  })
  it("the intro says medications stay", () => {
    expect(src).toContain("Your medications stay the same unless you change them on the review screen")
  })
})

const MEDS_NOTE = "Your medications stay as they are unless you choose a change below."
