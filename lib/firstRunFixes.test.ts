import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"
import type { ParsedSchedule } from "./types"
import { addDays, calculateBufferFromProgress, getTotalTreatmentWeeks, todayDateString } from "./schedule"
import { bufferAtStart, bufferSummaryText, getBufferInfoCopy } from "./bufferInfo"
import { PASTE_WHOLE_SECTION } from "./parseClient"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")
const onboarding = read("app", "onboarding", "page.tsx")
const daily = read("components", "DailyView.tsx")
const parser = read("components", "PlanParser.tsx")

function sourceFiles(): string[] {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(name) && !/\.test\.ts$/.test(name)) files.push(p)
    }
  }
  for (const d of ["app", "components", "lib"]) walk(join(root, d))
  return files
}

const weeks = (n: number) => Array.from({ length: n }, (_, i) => ({ week: i + 1, dose: i + 1, unit: "g", isFinal: i === n - 1 }))
const schedule = {
  maintenanceFoods: [], weeklyFoods: [], recommendedFoods: [], medications: [],
  treatmentFoods: [{ name: "Peanut", weeks: weeks(4) }, { name: "Egg", weeks: weeks(3) }],
} as unknown as ParsedSchedule

describe("Task 65A: whole-section instruction above the paste box", () => {
  it("is the agreed text", () => {
    expect(PASTE_WHOLE_SECTION).toBe("Copy the whole Plan of Care section, from the start through the next visit, and paste it here.")
  })
  it("sits in the paste step, above the textarea, in the same style as the existing instruction", () => {
    const paste = parser.slice(parser.indexOf('{step === "paste" && ('))
    const at = paste.indexOf("{PASTE_WHOLE_SECTION}")
    expect(at).toBeGreaterThan(paste.indexOf("{PASTE_INSTRUCTIONS}"))
    expect(at).toBeLessThan(paste.indexOf("<textarea"))
    expect(paste).toMatch(/<p className="text-sm mb-3" style=\{\{ color: "var\(--color-text-secondary\)" \}\}>\s*\{PASTE_WHOLE_SECTION\}/)
  })
})

describe("Task 65B: buffer days on the confirmation screen", () => {
  const appt = addDays(todayDateString(), 40)
  it("uses Today's calculation with the same arguments (total treatment weeks, slowest week, completed days)", () => {
    for (const flies of [false, true]) {
      for (const pos of [{ week: 1, day: 1 }, { week: 2, day: 5 }]) {
        expect(bufferAtStart(schedule, appt, pos, flies)).toEqual(
          calculateBufferFromProgress(appt, getTotalTreatmentWeeks(schedule), pos.week, pos.day - 1, flies))
      }
    }
  })
  it("the travel day takes one more day off", () => {
    const a = bufferAtStart(schedule, appt, { week: 1, day: 1 }, false)
    const b = bufferAtStart(schedule, appt, { week: 1, day: 1 }, true)
    expect(a.kind).toBe("days")
    if (a.kind === "days" && b.kind === "days") expect(b.count).toBe(a.count - 1)
    // 4 weeks from W1D1: final Day 7 is today + 27; the appointment day itself never counts.
    expect(a).toEqual({ kind: "days", count: 40 - 27 - 1 })
  })
  it("shows days, days behind, or a dash with nothing to count from", () => {
    expect(bufferSummaryText({ kind: "days", count: 1 })).toBe("1 buffer day")
    expect(bufferSummaryText({ kind: "days", count: 3 })).toBe("3 buffer days")
    expect(bufferSummaryText({ kind: "behind", count: 2 })).toBe("2 days behind")
    expect(bufferSummaryText({ kind: "hidden" })).toBe("—")
    expect(bufferSummaryText(bufferAtStart(schedule, addDays(todayDateString(), 10), { week: 1, day: 1 }, false))).toMatch(/days behind$/)
  })
  it("onboarding computes it from the slowest starting position, as soon as a date is set", () => {
    expect(onboarding).toContain("bufferAtStart(schedule, appointmentDate || null, slowestPosition, fliesToAppointments ?? false)")
    expect(onboarding).toContain('{ label: "Buffer days", value: appointmentDate ? bufferText : addDateButton, info: true }')
    expect(onboarding).not.toMatch(/calculateBufferFromProgress|getMaxWeek/)
  })
  it("no date: both rows say Add date and go back to the date step, never a bare dash", () => {
    expect(onboarding).toMatch(/onClick=\{\(\) => setStep\(2\)\}\s*>\s*Add date\s*<\/button>/)
    expect(onboarding).toMatch(/year: "numeric",\s*\}\)\s*: addDateButton,/)
  })
  it("the explanation is one component and one text, used by Today and the confirmation screen", () => {
    expect(daily).toContain("<BufferInfoButton onClick={() => setInfoSheetOpen(true)} />")
    expect(daily).toContain("<BufferInfoSheet open={infoSheetOpen}")
    expect(onboarding).toContain('<BufferInfoButton tone="onLight" onClick={() => setBufferInfoOpen(true)} />')
    expect(onboarding).toContain("<BufferInfoSheet open={bufferInfoOpen}")
    const withText = sourceFiles().filter(f => readFileSync(f, "utf8").includes("Buffer days are the days between")).map(f => f.slice(root.length + 1))
    expect(withText).toEqual(["lib/bufferInfo.ts"])
    expect(getBufferInfoCopy(true)).toMatch(/and the day before \(for travel\) are not counted as buffer days\.$/)
    expect(getBufferInfoCopy(false)).toMatch(/is not counted as a buffer day\.$/)
  })
})

describe("Task 65C: the group is called Non-daily foods wherever a user sees it", () => {
  // Comments are not visible: drop // lines, /* */ and JSDoc blocks before checking.
  const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "")
  const visible = sourceFiles().map(f => ({ f: f.slice(root.length + 1), s: stripComments(readFileSync(f, "utf8")) }))
  it("no visible Weekly foods / Weekly maintenance / weekly group labels remain", () => {
    for (const { f, s } of visible) {
      expect(s, f).not.toMatch(/Weekly (maintenance )?foods?(?![A-Za-z])|>\s*Weekly\s*<|Morning \(weekly\)|daily and weekly foods|maintenance, weekly\)/)
    }
  })
  it("the new labels are in place", () => {
    expect(read("components", "WeeklyFoodsSection.tsx")).toMatch(/>\s*Non-daily foods\s*</)
    expect(read("app", "edit-foods", "page.tsx")).toContain(">Non-daily foods</p>")
    expect(read("app", "edit-foods", "page.tsx")).toContain('<option value="weekly">Non-daily maintenance food</option>')
    expect(read("components", "FoodItem.tsx")).toMatch(/>\s*Non-daily\s*<\/span>/)
    expect(read("components", "ScheduleReview.tsx")).toContain("Morning (non-daily)")
    expect(read("components", "NewCycleReview.tsx")).toContain("Morning (non-daily)")
  })
  it("internal keys and values are unchanged", () => {
    expect(read("app", "edit-foods", "page.tsx")).toContain('value="weekly"')
    expect(read("lib", "schedule.ts")).toContain('"morning-weekly-"')
  })
})
