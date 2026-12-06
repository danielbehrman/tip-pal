import { describe, it, expect } from "vitest"
import { filterPlanText } from "./planFilter"
import { buildParseRequest } from "./parseClient"
import { FAKE_CLINIC_EXPORT, FAKE_EXPORT_IDENTIFIERS, FAKE_EXPORT_NOT_SENT } from "./fixtures/clinicExport"

// Build 6 fix round: the filter against a fake export laid out like the real
// patient-portal visit summary (fixture: lib/fixtures/clinicExport.ts).
function run() {
  const r = filterPlanText(FAKE_CLINIC_EXPORT, { knownNames: [] })
  if (!r.ok) throw new Error("expected sections")
  return r
}

describe("real-layout export: identifiers never leave the device", () => {
  const r = run()
  it("no identifier is in the filtered text", () => {
    for (const id of FAKE_EXPORT_IDENTIFIERS) expect(r.text.toLowerCase(), id).not.toContain(id.toLowerCase())
  })
  it("no identifier is in the outgoing request (body, headers, URL)", () => {
    const wire = JSON.stringify(buildParseRequest(r.text, "token-abc", "https://api.example.test")).toLowerCase()
    for (const id of FAKE_EXPORT_IDENTIFIERS) expect(wire, id).not.toContain(id.toLowerCase())
  })
})

describe("bug 1: only the plan's own medications are sent", () => {
  const r = run()
  it("keeps the plan's Medications section", () => {
    expect(r.text).toContain("Zyrtec 5 mg")
    expect(r.text).toContain("Flovent 2 puffs daily")
  })
  it("drops the Current Medications history table, antibiotics, creams and eye drops", () => {
    for (const bad of FAKE_EXPORT_NOT_SENT) expect(r.text.toLowerCase(), bad).not.toContain(bad.toLowerCase())
  })
  it("an all-caps directions line ending in DAILY does not start a food section", () => {
    const t = filterPlanText("Current Medications\nmetronidazole 0.75 % topical gel\nAPPLY TOPICALLY TO THE AFFECTED AREA TWICE DAILY\nnystatin oral suspension\nDaily\nPeanut 1 tsp", { knownNames: [] })
    if (!t.ok) throw new Error("expected sections")
    expect(t.text).not.toMatch(/nystatin|metronidazole|TOPICALLY/i)
    expect(t.text).toContain("Peanut 1 tsp")
  })
  it.each(["Medication List", "Home Medications", "Active Medications", "Medication History", "Prescriptions", "Medications Administered"])(
    "%s is not sent", header => {
      const t = filterPlanText(`Daily\nPeanut 1 tsp\n${header}\namoxicillin 250 mg twice daily`, { knownNames: [] })
      if (!t.ok) throw new Error("expected sections")
      expect(t.text).not.toContain("amoxicillin")
    })
})

describe("bug 2: the 'on or around' appointment date reaches the parse", () => {
  const r = run()
  it("is sent as a next-appointment line with its date", () => {
    expect(r.text).toContain("Next appointment: on or around 06/19/2026")
  })
  it("the appointment name and provider next to it are not sent", () => {
    expect(r.text).not.toContain("Food Challenge Zone")
    expect(r.text).not.toContain("Quintero")
  })
  it("sends only the earliest when there are several", () => {
    const t = filterPlanText("Daily\nPeanut 1 tsp\nAppointments\nLab draw\non or around 09/02/2026\nChallenge\non or around 07/31/2026", { knownNames: [] })
    if (!t.ok) throw new Error("expected sections")
    expect(t.text).toContain("Next appointment: on or around 07/31/2026")
    expect(t.text).not.toContain("09/02/2026")
  })
})

describe("bug 3: Special Considerations are not sent", () => {
  const r = run()
  it("none of its lines are sent", () => {
    for (const bad of ["Special Considerations", "Dust Mite", "Cat Avoidance", "EoE Risk", "Pulmonary Follow-Up"]) expect(r.text, bad).not.toContain(bad)
  })
  it("'Follow up: 9 weeks' is still sent", () => {
    expect(r.text).toContain("Follow up: 9 weeks")
  })
})

describe("bug 4: a header with its list on the same line is a section", () => {
  it("is recognised on its own, not only inside another section", () => {
    const t = filterPlanText("Assessment\nTolerated well\nRecommended Foods (3-5x) times a week: 1 Apple, 1 Pear, 1/8 tsp Coconut Flour", { knownNames: [] })
    if (!t.ok) throw new Error("expected sections")
    expect(t.text).toContain("Recommended Foods (3-5x) times a week: 1 Apple, 1 Pear, 1/8 tsp Coconut Flour")
    expect(t.sections).toContain("Recommended Foods (3-5x) times a week")
    expect(t.text).not.toContain("Tolerated")
  })
  it("the lines after it stay in that section", () => {
    const t = filterPlanText("Notes\nRecommended Foods (3-5x) times a week: 1 Apple\n1/4 tsp Sunflower Seed", { knownNames: [] })
    if (!t.ok) throw new Error("expected sections")
    expect(t.text).toContain("1/4 tsp Sunflower Seed")
  })
  it("in the export, it follows Special Considerations and is still sent", () => {
    expect(run().text).toContain("Recommended Foods (3-5x) times a week: 1 Apple, 1 Pear, 1/8 tsp Coconut Flour, 1/4 tsp Sunflower Seed (Crushed), 1/4 tsp Chickpea Flour, 1oz Beef")
  })
})

describe("real-layout export: the skip rules are not sent", () => {
  it("drops the lines under 'Please skip ... for:'", () => {
    const t = run().text
    expect(t).not.toContain("Fever over")
    expect(t).not.toContain("antibiotics")
  })
})

describe("real-layout export: the schedule content is all sent", () => {
  const r = run()
  it.each([
    "DAILY: Denatured Goat Milk (30 ml CAPPED), Cashew (1 teaspoons CAPPED), Hazelnut (3 nuts), Hen Egg Yolk (6 ml CAPPED)",
    "Weekly: Pine Nut (20), Macadamia Nut (1), Flax Seed (1/4 tsp) crushed, Almond (4) and Brazil Nut (1).",
    "Treatment Food 1 : Sesame Seed (Crushed)",
    "Sesame Seed (Crushed) 300 mg Daily and continue this dose until next visit",
    "Treatment Food 2 : Walnut",
    "Walnut 4 g Daily and continue this dose until next visit",
    "Next visit: (Visit #7)",
  ])("%s", line => expect(r.text).toContain(line))
})
