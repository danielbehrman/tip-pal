import { describe, it, expect } from "vitest"
import { filterPlanText } from "./planFilter"
import { buildParseRequest } from "./parseClient"
import { FAKE_CLINIC_NOTE, FAKE_NOTE_IDENTIFIERS } from "./fixtures/clinicNote"

function ok(text: string, names: string[] = []) {
  const r = filterPlanText(text, { knownNames: names })
  if (!r.ok) throw new Error("expected sections")
  return r
}

describe("D6: only food, medication and next-visit parts leave the device", () => {
  const r = ok(FAKE_CLINIC_NOTE)

  it("no identifier from the fake clinic note is in the filtered text", () => {
    for (const id of FAKE_NOTE_IDENTIFIERS) expect(r.text, id).not.toContain(id)
  })

  it("no identifier is in the outgoing request (body, headers, URL)", () => {
    const req = buildParseRequest(r.text, "token-abc", "https://api.example.test")
    const wire = JSON.stringify(req)
    for (const id of FAKE_NOTE_IDENTIFIERS) expect(wire, id).not.toContain(id)
    expect(req.url).toBe("https://api.example.test/api/parse-schedule")
    expect(req.init.method).toBe("POST")
    expect((req.init.headers as Record<string, string>).Authorization).toBe("Bearer token-abc")
    expect(JSON.parse(req.init.body as string)).toEqual({ text: r.text })
  })

  it("keeps the schedule content", () => {
    for (const line of [
      "MAINTENANCE FOODS - DAILY", "Peanut butter 1 tsp", "Cashew 2 pieces", "Sesame seed 1/4 tsp - crush before serving",
      "Weekly", "Almond flour 2 tbsp", "3 / Week", "Egg (baked) 1 muffin",
      "TREATMENT FOODS", "Walnut powder", "Week 1: 50 mg", "Week 3: 150 mg - continue at final dose",
      "Recommended Foods", "Pistachio 3-5x/week 5 pieces", "Daily Medications", "Cetirizine 5 mg once daily",
    ]) expect(r.text, line).toContain(line)
  })

  it("keeps the next visit and its date (needed for the appointment date)", () => {
    expect(r.text).toMatch(/Next visit: \(Visit #12\) 01\/14\/2027 at 9:30 AM/)
  })

  it("drops the letterhead, patient block, assessment, scenario kit and signature", () => {
    for (const gone of ["PLAN OF CARE", "Assessment", "tolerated", "Scenario Kit", "EpiPen", "signed", "Visit date", "Visit 11"]) {
      expect(r.text, gone).not.toContain(gone)
    }
  })

  it("removes a name inside a kept line but keeps the dose", () => {
    expect(r.text).toContain("Continue cashew at 2 pieces every morning")
  })

  it("drops long narrative lines with no number, even in a food section", () => {
    expect(r.text).not.toContain("keep eating these foods")
  })

  it("drops contact lines inside a kept section", () => {
    expect(r.text).not.toContain("Questions?")
  })

  it("reports what was left out", () => {
    expect(r.droppedLines).toBeGreaterThan(20)
    expect(r.sections).toEqual(["MAINTENANCE FOODS - DAILY", "Weekly", "3 / Week", "TREATMENT FOODS", "Recommended Foods", "Daily Medications"])
  })
})

describe("D6: the stored child name is removed too", () => {
  it("removes a known name that no label gave away", () => {
    const r = ok("Daily\nSam's peanut 1 tsp\nCashew 2 pieces", ["Sam"])
    expect(r.text).not.toMatch(/\bSam\b/)
    expect(r.text).toContain("peanut 1 tsp")
  })
})

describe("D6: no recognised sections means nothing is sent", () => {
  it.each([
    ["a letter", "Dear Carla,\nThanks for coming in today. See you soon.\nDr. Natarajan"],
    ["only a patient block", "Patient: Mia Hale\nDOB: 03/14/2019\nMRN: 88412037"],
    ["only a next visit", "Next visit: (Visit #12) 01/14/2027"],
    ["empty", "   \n  "],
  ])("%s", (_, text) => {
    const r = filterPlanText(text, { knownNames: [] })
    expect(r.ok).toBe(false)
  })
})

describe("D6: header variants", () => {
  it.each([
    ["## Weekly", "Almond 2 tbsp"],
    ["Medications:", "Cetirizine 5 mg once daily"],
    ["Days 1, 4", "Hazelnut 3 pieces"],
    ["Up to 2 / week", "Oat 1 cup"],
    ["2x per week", "Lentil 1 tbsp"],
    ["Maintenance", "Peanut 1 tsp"],
    ["Escalation foods", "Week 1: 10 mg"],
  ])("%s keeps its foods", (header, line) => {
    const r = ok(`Patient: Ann Lee\n${header}\n${line}\nAssessment\n${line} noted by Ann Lee`)
    expect(r.text).toContain(line)
    expect(r.text).not.toContain("Ann")
    expect(r.text).not.toContain("noted by")
  })

  it("an emergency medication section is not sent", () => {
    const r = ok("Daily Medications\nCetirizine 5 mg\nEmergency Medications\nEpinephrine 0.15 mg")
    expect(r.text).not.toContain("Epinephrine")
  })

  it("keeps other next-appointment wordings and their dates", () => {
    expect(ok("Daily\nPeanut 1 tsp\nNext appointment: January 14, 2027").text).toContain("Next appointment: January 14, 2027")
    expect(ok("Daily\nPeanut 1 tsp\nFollow-up visit on 2027-01-14").text).toContain("Follow-up visit on 2027-01-14")
  })

  it("removes dates of birth and other dates outside next-visit lines", () => {
    const r = ok("Daily\nPeanut 1 tsp started 03/14/2019\nNext visit: 01/14/2027")
    expect(r.text).not.toContain("03/14/2019")
    expect(r.text).toContain("01/14/2027")
  })

  it("does not mistake a dose for a ZIP code or record number", () => {
    const r = ok("Treatment\nPeanut protein\nWeek 9: 12000 mg")
    expect(r.text).toContain("12000 mg")
  })
})

describe("D6: page footers repeated inside a section", () => {
  it("drops a footer line with the patient's details in the middle of a kept section", () => {
    const note = [
      "Patient: Mia Rodriguez-Hale",
      "TREATMENT FOODS",
      "Walnut powder",
      "Week 1: 50 mg",
      "Mia Rodriguez-Hale   DOB: 03/14/2019   MRN: 88412037   Page 2 of 3",
      "Week 2: 100 mg",
      "Printed 11/21/2026 by front desk",
    ].join("\n")
    const r = ok(note)
    expect(r.text).toContain("Week 2: 100 mg")
    for (const bad of ["Mia", "Hale", "03/14/2019", "88412037", "DOB", "MRN", "Page 2", "Printed"]) expect(r.text, bad).not.toContain(bad)
  })
})
