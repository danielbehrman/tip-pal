import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")

describe("NewCycleFlow wiring (Slice 2a Task 28)", () => {
  const src = read("components/NewCycleFlow.tsx")
  it("resolves the upcoming visit from the notes' next visit and the stored value, same rule for both variants", () => {
    expect(src).toMatch(/resolveUpcomingVisit\(parsedSchedule\.nextVisitNumber, previousVisit\)/)
    expect(src).not.toMatch(/parsedSchedule\.visitNumber \?\? null,/)
    expect(src).not.toMatch(/resolveUpcomingVisit\([^)]*variant/)
  })
  it("prunes stored groups against the new plan and passes the kept groups to the archive", () => {
    expect(src).toMatch(/pruneGroups\(storedGroups, parsedSchedule\)/)
    expect(src).toMatch(/archiveAndStartNewCycle\([\s\S]*?groupPrune \? groupPrune\.kept : null\s*\)/)
    expect(src).toContain("groupRemovalMessage(")
  })
  it("passes null (leave groups alone) when the stored groups could not be loaded", () => {
    expect(src).toMatch(/fetchFoodGroups\(\)\.catch\(\(\) => null\)/)
  })
  it("labels the visit as upcoming and says where it came from", () => {
    expect(src).toContain("Upcoming visit")
    expect(src).not.toContain("Visit transition")
    expect(src).toContain("From the notes")
    expect(src).toContain("Suggested: last visit plus one. Change it in Settings.")
    expect(src).toContain("Enter it in Settings, next to the appointment date.")
  })
  it("keeps the existing reset: confirm still archives, clears progress, then goes to positions", () => {
    const confirm = src.slice(src.indexOf("async function handleConfirm"), src.indexOf("function handlePositionChange"))
    expect(confirm.indexOf("archiveAndStartNewCycle(")).toBeLessThan(confirm.indexOf("clearFoodProgress()"))
    expect(confirm).toContain('setView("position")')
  })
})

describe("Today and Settings labels", () => {
  it("Today header uses the upcoming label", () => {
    expect(read("components/DailyView.tsx")).toContain("upcomingVisitLabel(visitNumber)")
  })
  it("Settings shows Upcoming visit directly after Next appointment", () => {
    const s = read("app/settings/page.tsx")
    const appt = s.indexOf(">Next appointment<")
    const visit = s.indexOf(">Upcoming visit<")
    expect(appt).toBeGreaterThan(-1)
    expect(visit).toBeGreaterThan(appt)
    expect(s.slice(appt, visit)).not.toContain("Travel")
    expect(s).not.toContain(">Visit number<")
  })
})
