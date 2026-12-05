import { describe, it, expect } from "vitest"
import { cleanVisitText, suggestNextVisit, resolveUpcomingVisit, formatVisit, upcomingVisitLabel } from "./visitNumber"

describe("cleanVisitText (DA2 forms)", () => {
  it.each([
    ["Next visit: (Visit #12)", "12"],
    ["Next Visit: Visit #12", "12"],
    ["(Visit #12)", "12"],
    ["Visit 12", "12"],
    ["visit #12", "12"],
    ["#12", "12"],
    ["12", "12"],
    [" 12 ", "12"],
    ["Tolerance Visit 1", "Tolerance Visit 1"],
    ["Next visit: Tolerance Visit 1", "Tolerance Visit 1"],
    ["Remission Visit 2", "Remission Visit 2"],
    ["Annual Remission Visits", "Annual Remission Visits"],
  ])("%j gives %j", (input, out) => expect(cleanVisitText(input)).toBe(out))

  it.each([[""], ["   "], ["Next visit:"], [12], [null], [undefined], [{}]])("%j gives undefined", input => {
    expect(cleanVisitText(input)).toBeUndefined()
  })
})

describe("suggestNextVisit (plus one, numbers only)", () => {
  it.each([
    ["11", "12"], ["Visit 11", "12"], ["visit #9", "10"], [" 20 ", "21"],
    ["Tolerance Visit 1", null], ["Remission Visit 2", null], ["Annual Remission Visits", null],
    ["Tolerance 1", null], ["Launch", null], ["", null], [null, null], [undefined, null],
  ])("%j gives %j", (prev, out) => expect(suggestNextVisit(prev)).toBe(out))
})

describe("resolveUpcomingVisit (one rule for Re-parse and New Cycle, DA1)", () => {
  it("1. uses the explicit next-visit line from the notes", () => {
    expect(resolveUpcomingVisit("12", "11")).toEqual({ value: "12", source: "notes" })
    expect(resolveUpcomingVisit("Next visit: (Visit #12)", null)).toEqual({ value: "12", source: "notes" })
    expect(resolveUpcomingVisit("Tolerance Visit 1", "20")).toEqual({ value: "Tolerance Visit 1", source: "notes" })
  })
  it("2. otherwise suggests the stored number plus one, numbers only", () => {
    expect(resolveUpcomingVisit(undefined, "11")).toEqual({ value: "12", source: "suggested" })
    expect(resolveUpcomingVisit("", "Visit 11")).toEqual({ value: "12", source: "suggested" })
    expect(resolveUpcomingVisit(undefined, "Tolerance Visit 1")).toEqual({ value: null, source: "none" })
    expect(resolveUpcomingVisit(undefined, "Annual Remission Visits")).toEqual({ value: null, source: "none" })
  })
  it("3. otherwise blank", () => {
    expect(resolveUpcomingVisit(undefined, null)).toEqual({ value: null, source: "none" })
    expect(resolveUpcomingVisit("   ", "")).toEqual({ value: null, source: "none" })
  })
})

describe("labels", () => {
  it("formats numbers as Visit N and leaves names as written", () => {
    expect(formatVisit("12")).toBe("Visit 12")
    expect(formatVisit("Tolerance Visit 1")).toBe("Tolerance Visit 1")
  })
  it("says the visit is the next one", () => {
    expect(upcomingVisitLabel("12")).toBe("Next: Visit 12")
    expect(upcomingVisitLabel("Annual Remission Visits")).toBe("Next: Annual Remission Visits")
    expect(upcomingVisitLabel(null)).toBeNull()
    expect(upcomingVisitLabel("  ")).toBeNull()
  })
})
