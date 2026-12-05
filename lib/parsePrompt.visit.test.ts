import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const src = readFileSync(join(__dirname, "../app/api/parse-schedule/route.ts"), "utf8")

describe("parser: next visit (DA2)", () => {
  it("asks for nextVisitNumber from an explicit next-visit line only", () => {
    expect(src).toContain('"nextVisitNumber"')
    expect(src).toContain("Next visit: (Visit #12)")
    expect(src).toMatch(/nextVisitNumber:[^\n]*Never derive it from the current visit/)
    expect(src).toMatch(/nextVisitNumber[^\n]*Omit/)
  })
  it("sanitizes it in app code before returning (build 6: inside pickSchedule)", () => {
    const pick = readFileSync(join(__dirname, "server/pickSchedule.ts"), "utf8")
    expect(pick).toMatch(/const next = cleanVisitText\(o\.nextVisitNumber\)/)
    expect(src).toMatch(/const schedule = pickSchedule\(parsed\)/)
  })
})
