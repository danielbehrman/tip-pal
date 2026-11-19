// QA scenarios for the Weekly Maintenance Foods tracker, generated from the
// BRIEF.md ticket's acceptance criteria and plans/PHASE-4-WEEKLY-FOODS.md
// Task 7's checklist. Each case replays the exact data the Today tab and
// DayEditor feed into getWeekWindow/getWeeklyFoodStatus.
import { describe, it, expect } from "vitest"
import { getWeekWindow, getWeeklyFoodStatus, formatGivenTag, classifyDoseLogDay, weeklyFoodCheckAction, weeklyGroupCheckKeys, weeklyBehindLabel, WeeklyFoodStatus } from "./schedule"
import { buildWeeklyItems, buildMorningItems } from "./morningItems"
import { DoseLogDay, FoodGroup, ParsedSchedule, WeeklyFood } from "./types"

const CYCLE = "2026-09-01"
const weeklyFoods: WeeklyFood[] = [
  { name: "Sesame", dose: 1, unit: "tsp", prepNote: null },
  { name: "Flax", dose: 1, unit: "tsp", prepNote: null },
  { name: "Hemp", dose: 1, unit: "tsp", prepNote: null },
]
const K = (name: string) => `morning-weekly-${name}`

function row(date: string, week: number, checked: Record<string, boolean> = {}, synthetic = false, day = 1): DoseLogDay {
  return {
    id: date,
    week,
    day,
    completedAt: synthetic ? `${date}T12:00:00.000Z` : `${date}T15:00:00.000Z`,
    doseDate: date,
    rampFinalized: true,
    checkedFoods: checked,
    scheduleSnapshot: null,
    morningSkipped: false,
    eveningSkipped: false,
  }
}

// Mirrors DailyView: fetched rows stop at yesterday; today is overlaid with live checks.
function todayStatus(cycleDays: DoseLogDay[], today: string, anchorWeek: number, live: Record<string, boolean>, day = 1) {
  const rows = [...cycleDays.filter(d => d.doseDate !== today), row(today, anchorWeek, live, false, day)]
  return getWeeklyFoodStatus(getWeekWindow(rows, today, anchorWeek, CYCLE), weeklyFoods, today, day)
}

// Mirrors DayEditor: the edited day's row is replaced by the draft.
function editorStatus(fetched: DoseLogDay[], entry: DoseLogDay, draft: Record<string, boolean>) {
  const rows = [...fetched.filter(r => r.doseDate !== entry.doseDate), { ...entry, checkedFoods: draft }]
  return getWeeklyFoodStatus(getWeekWindow(rows, entry.doseDate, entry.week, CYCLE), weeklyFoods, entry.doseDate, entry.day)
}

describe("QA 1–2: Today, first use and all-at-once", () => {
  it("shows 0 of 3 before any give, with no row for today yet", () => {
    const s = todayStatus([row("2026-09-01", 1)], "2026-09-02", 1, {})
    expect([s.givenCount, s.total, s.allGiven]).toEqual([0, 3, false])
  })
  it("is 3 of 3 · Done when all are checked today", () => {
    const s = todayStatus([row("2026-09-01", 1)], "2026-09-02", 1, { [K("Sesame")]: true, [K("Flax")]: true, [K("Hemp")]: true })
    expect([s.givenCount, s.allGiven]).toEqual([3, true])
  })
})

describe("QA 3: split across three days", () => {
  it("is Done only once the last food is given", () => {
    const past = [row("2026-09-01", 1, { [K("Sesame")]: true }), row("2026-09-03", 1, { [K("Flax")]: true })]
    expect(todayStatus(past, "2026-09-04", 1, {}).allGiven).toBe(false)
    expect(todayStatus(past, "2026-09-04", 1, { [K("Hemp")]: true }).allGiven).toBe(true)
  })
})

describe("QA 4–5: given earlier, tap again, untap", () => {
  const past = [row("2026-09-06", 1, { [K("Sesame")]: true })] // Sun
  it("tags the earlier give and leaves today's box empty", () => {
    const s = todayStatus(past, "2026-09-08", 1, {})
    expect(formatGivenTag(s.givenDates.get("Sesame")!, "2026-09-08")).toBe("Given Sun")
  })
  it("records a second give, and untapping it keeps the earlier one", () => {
    expect(todayStatus(past, "2026-09-08", 1, { [K("Sesame")]: true }).givenDates.get("Sesame")).toEqual(["2026-09-06", "2026-09-08"])
    const after = todayStatus(past, "2026-09-08", 1, { [K("Sesame")]: false })
    expect(after.givenDates.get("Sesame")).toEqual(["2026-09-06"])
    expect(after.givenCount).toBe(1)
  })
})

describe("QA 6: uncheck the sole give in DayEditor", () => {
  it("drops the count and clears Done, seen from a later day too", () => {
    const fetched = [
      row("2026-09-01", 1, { [K("Sesame")]: true }),
      row("2026-09-02", 1, { [K("Flax")]: true, [K("Hemp")]: true }),
      row("2026-09-03", 1),
    ]
    expect(editorStatus(fetched, fetched[0], fetched[0].checkedFoods).allGiven).toBe(true)
    const s = editorStatus(fetched, fetched[0], { [K("Sesame")]: false })
    expect([s.givenCount, s.allGiven]).toEqual([2, false])
    // After Save, Today (2026-09-04) sees the saved row.
    const saved = [{ ...fetched[0], checkedFoods: { [K("Sesame")]: false } }, ...fetched.slice(1)]
    expect(todayStatus(saved, "2026-09-04", 1, {}).givenCount).toBe(2)
  })
})

describe("QA 7: weekly group check writes per-member keys", () => {
  const seeds: FoodGroup = { id: "g", name: "Seeds", foodNames: ["Sesame", "Flax"], sortOrder: 0 }
  it("the group's keys are morning-weekly-<member>", () => {
    const [group] = buildWeeklyItems(weeklyFoods, [seeds])
    expect(group.type).toBe("group")
    if (group.type !== "group") return
    expect(group.foods.map(f => `${f.prefix}-${f.food.name}`)).toEqual([K("Sesame"), K("Flax")])
  })
  it("a weekly group never appears in the daily morning list", () => {
    expect(buildMorningItems([{ name: "Milk", dose: 1, unit: "ml", capped: false, prepNote: null }], [seeds]))
      .toEqual([{ type: "standalone", food: expect.objectContaining({ name: "Milk" }), prefix: "morning" }])
  })
  it("checking the group gives each member today; unchecking removes only today's", () => {
    const past = [row("2026-09-01", 1, { [K("Sesame")]: true })]
    const on = todayStatus(past, "2026-09-02", 1, { [K("Sesame")]: true, [K("Flax")]: true })
    expect(on.givenDates.get("Flax")).toEqual(["2026-09-02"])
    const off = todayStatus(past, "2026-09-02", 1, { [K("Sesame")]: false, [K("Flax")]: false })
    expect(off.givenDates.get("Sesame")).toEqual(["2026-09-01"])
    expect(off.givenDates.get("Flax")).toEqual([])
  })
})

describe("QA 8: week rollover at Day 1", () => {
  it("resets to 0 on the first row of the next treatment week", () => {
    const past = ["01", "02", "03", "04", "05", "06", "07"].map(d => row(`2026-09-${d}`, 1, { [K("Sesame")]: true, [K("Flax")]: true, [K("Hemp")]: true }))
    expect(todayStatus(past, "2026-09-08", 2, {}).givenCount).toBe(0)
    // A past day in week 1 still reads its own week as Done.
    expect(editorStatus([...past, row("2026-09-08", 2)], past[2], past[2].checkedFoods).allGiven).toBe(true)
  })
})

describe("QA 9: frozen week longer than 10 days", () => {
  it("still counts a give from 13 days earlier in the same week", () => {
    const past = Array.from({ length: 13 }, (_, i) =>
      row(`2026-09-${String(i + 1).padStart(2, "0")}`, 2, i === 0 ? { [K("Sesame")]: true } : {}))
    const s = todayStatus(past, "2026-09-14", 2, {})
    expect(s.givenDates.get("Sesame")).toEqual(["2026-09-01"])
  })
})

describe("QA 10/12: past day status and fetch failure inputs", () => {
  it("a past day uses its own row's week", () => {
    const rows = [row("2026-09-07", 1, { [K("Hemp")]: true }), row("2026-09-08", 2), row("2026-09-09", 2, { [K("Flax")]: true })]
    const s = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-08", 2, CYCLE), weeklyFoods)
    expect(s.givenDates.get("Hemp")).toEqual([])
    expect(s.givenDates.get("Flax")).toEqual(["2026-09-09"])
  })
})

describe("QA 13: History status ignores weekly foods", () => {
  const sched: ParsedSchedule = {
    treatmentFoods: [{ name: "Peanut", weeks: [{ week: 1, dose: 1, unit: "mg", isFinal: false }] }],
    maintenanceFoods: [{ name: "Milk", dose: 1, unit: "ml", capped: false, prepNote: null }],
    weeklyFoods,
    recommendedFoods: [],
    medications: [],
  }
  it("Day 7 with every daily item checked is complete, weekly checked or not", () => {
    for (const weekly of [{}, { [K("Sesame")]: true }]) {
      const e = { ...row("2026-09-07", 1, { "evening-Peanut": true, "morning-Milk": true, ...weekly }, false, 7), scheduleSnapshot: sched }
      expect(classifyDoseLogDay(e, sched)).toBe("complete")
    }
  })
})

describe("QA 16: accepted gap — auto-filled row edited with a wrong stored week", () => {
  it("the give counts toward the row's stored week, not the real one (documented, not fixed)", () => {
    // Real position on 09-03 was week 1; the gap-fill stored week 2.
    const rows = [row("2026-09-01", 1), row("2026-09-02", 1), row("2026-09-03", 2, { [K("Sesame")]: true }, true), row("2026-09-04", 1)]
    expect(getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-04", 1, CYCLE), weeklyFoods).givenDates.get("Sesame")).toEqual([])
    expect(getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-03", 2, CYCLE), weeklyFoods).givenDates.get("Sesame")).toEqual(["2026-09-03"])
  })
  it("an auto-filled row with no gives never splits the real week", () => {
    const rows = [row("2026-09-01", 1, { [K("Sesame")]: true }), row("2026-09-02", 2, {}, true), row("2026-09-03", 1)]
    expect(todayStatus(rows, "2026-09-04", 1, {}).givenDates.get("Sesame")).toEqual(["2026-09-01"])
  })
})

describe("New cycle reset", () => {
  it("prior-cycle gives never count in the new cycle", () => {
    const rows = [row("2026-08-31", 1, { [K("Sesame")]: true })]
    expect(todayStatus(rows, "2026-09-01", 1, {}).givenCount).toBe(0)
  })
})

// Reviewer L1/L2: both come from stored row weeks never being rewritten
// (same root cause as Architect decision 1). These document current behavior
// for Project Owner review. They are not fixes.
describe("Reviewer L1: trailing edit moves today back across a week boundary", () => {
  it("today's window stops at a later-stored row week, dropping earlier gives", () => {
    // Stored when tapped: 09-01..09-07 week 1, 09-08 week 2 Day 1.
    const past = [
      ...["01", "02", "03", "04", "05", "06"].map(d => row(`2026-09-${d}`, 1)),
      row("2026-09-07", 1, { [K("Sesame")]: true }),
      row("2026-09-08", 2),
    ]
    // Two past treatment checks are unchecked in DayEditor, so the recomputed
    // anchor puts today (09-09) back in week 1.
    const s = todayStatus(past, "2026-09-09", 1, {})
    expect(s.givenDates.get("Sesame")).toEqual([]) // the 09-07 give is not seen
  })
})

describe("Reviewer L2: viewing an auto-filled day whose stored week is wrong", () => {
  it("shows that day's stored week alone, so the status reads low", () => {
    const rows = [row("2026-09-01", 1, { [K("Sesame")]: true }), row("2026-09-02", 2, {}, true), row("2026-09-03", 1)]
    const s = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-02", 2, CYCLE), weeklyFoods)
    expect(s.givenCount).toBe(0) // the real week has Sesame given
  })
})

// QA 17–20: the repeat-give prompt. Mirrors WeeklyFoodsSection: checkFood runs
// weeklyFoodCheckAction; "confirm" holds the write until Record. Group taps run
// weeklyGroupCheckKeys, which writes or (all at target) confirms.
function tap(key: string, val: boolean, live: Record<string, boolean>, s: WeeklyFoodStatus | null, date: string, answer: "record" | "cancel") {
  const action = weeklyFoodCheckAction(key.slice("morning-weekly-".length), val, s, date)
  const prompted = action.kind === "confirm" ? action.message : null
  const next = action.kind === "write" || answer === "record" ? { ...live, [key]: val } : live
  return { prompted, next }
}

describe("QA 17: Today tab prompt, Cancel writes nothing", () => {
  const past = [row("2026-09-06", 1, { [K("Sesame")]: true })] // Sun
  it("prompts with the earlier weekday and leaves today unchanged on Cancel", () => {
    const s = todayStatus(past, "2026-09-09", 1, {})
    const { prompted, next } = tap(K("Sesame"), true, {}, s, "2026-09-09", "cancel")
    expect(prompted).toBe("Already given Sun. Record another?")
    expect(next).toEqual({})
    expect(todayStatus(past, "2026-09-09", 1, next).givenDates.get("Sesame")).toEqual(["2026-09-06"])
  })
  it("the first give of the week never prompts", () => {
    const s = todayStatus(past, "2026-09-09", 1, {})
    expect(tap(K("Flax"), true, {}, s, "2026-09-09", "cancel")).toEqual({ prompted: null, next: { [K("Flax")]: true } })
  })
  it("unchecking a give never prompts", () => {
    const live = { [K("Sesame")]: true }
    const s = todayStatus(past, "2026-09-09", 1, live)
    expect(tap(K("Sesame"), false, live, s, "2026-09-09", "cancel")).toEqual({ prompted: null, next: { [K("Sesame")]: false } })
  })
})

describe("QA 18: Record adds the give and the tag lists both days", () => {
  it("a later day's tag reads Given Sun, Wed", () => {
    const past = [row("2026-09-06", 1, { [K("Sesame")]: true })]
    const s = todayStatus(past, "2026-09-09", 1, {})
    const { next } = tap(K("Sesame"), true, {}, s, "2026-09-09", "record")
    expect(next).toEqual({ [K("Sesame")]: true })
    const saved = [...past, row("2026-09-09", 1, next)]
    const later = todayStatus(saved, "2026-09-10", 1, {})
    expect(formatGivenTag(later.givenDates.get("Sesame")!, "2026-09-10")).toBe("Given Sun, Wed")
    // And a third tap on the later day prompts with both days.
    expect(tap(K("Sesame"), true, {}, later, "2026-09-10", "cancel").prompted).toBe("Already given Sun, Wed. Record another?")
  })
})

describe("QA 19: DayEditor behaves the same", () => {
  const fetched = [row("2026-09-06", 1, { [K("Sesame")]: true }), row("2026-09-08", 1)]
  it("Cancel leaves the draft unchanged; Record adds the give", () => {
    const entry = fetched[1]
    const s = editorStatus(fetched, entry, entry.checkedFoods)
    const cancelled = tap(K("Sesame"), true, entry.checkedFoods, s, entry.doseDate, "cancel")
    expect(cancelled.prompted).toBe("Already given Sun. Record another?")
    expect(cancelled.next).toEqual({})
    const recorded = tap(K("Sesame"), true, entry.checkedFoods, s, entry.doseDate, "record")
    expect(editorStatus(fetched, entry, recorded.next).givenDates.get("Sesame")).toEqual(["2026-09-06", "2026-09-08"])
  })
  it("editing an earlier day prompts with the later give too", () => {
    const rows = [row("2026-09-06", 1), row("2026-09-08", 1, { [K("Sesame")]: true })]
    const s = editorStatus(rows, rows[0], {})
    expect(tap(K("Sesame"), true, {}, s, "2026-09-06", "cancel").prompted).toBe("Already given Tue. Record another?")
  })
})

describe("QA 20: group check records only ungiven members, no prompt", () => {
  const names = ["Sesame", "Flax", "Hemp"]
  it("some given: only the others are written", () => {
    const past = [row("2026-09-06", 1, { [K("Sesame")]: true })]
    const s = todayStatus(past, "2026-09-09", 1, {})
    expect(weeklyGroupCheckKeys(names, {}, s, "2026-09-09")).toEqual({ kind: "write", keys: [K("Flax"), K("Hemp")], value: true })
  })
  it("none given: every member is written", () => {
    const s = todayStatus([], "2026-09-09", 1, {})
    expect(weeklyGroupCheckKeys(names, {}, s, "2026-09-09")).toEqual({ kind: "write", keys: names.map(K), value: true })
  })
  it("a second group tap removes only today's gives", () => {
    const past = [row("2026-09-06", 1, { [K("Sesame")]: true })]
    const live = { [K("Flax")]: true, [K("Hemp")]: true }
    const s = todayStatus(past, "2026-09-09", 1, live)
    expect(weeklyGroupCheckKeys(names, live, s, "2026-09-09")).toEqual({ kind: "write", keys: [K("Flax"), K("Hemp")], value: false })
  })
  it("a member given earlier still prompts when tapped inside the group", () => {
    const past = [row("2026-09-06", 1, { [K("Sesame")]: true })]
    const s = todayStatus(past, "2026-09-09", 1, {})
    expect(tap(K("Sesame"), true, {}, s, "2026-09-09", "cancel").prompted).toBe("Already given Sun. Record another?")
  })
})

// Slice 1 QA 1–4: per-food targets.
describe("Slice 1 QA", () => {
  const foods: WeeklyFood[] = [
    { name: "Pumpkin Seed", dose: 0.25, unit: "tsp", prepNote: "Crush before serving", cadence: { kind: "minPerWeek", count: 3 } },
    { name: "Pine Nut", dose: 20, unit: "nuts", prepNote: null, cadence: { kind: "minPerWeek", count: 1 } },
  ]
  const P = K("Pumpkin Seed")
  const st = (rows: DoseLogDay[], today: string, day: number, live: Record<string, boolean>) => {
    const all = [...rows.filter(r => r.doseDate !== today), row(today, 1, live, false, day)]
    return getWeeklyFoodStatus(getWeekWindow(all, today, 1, CYCLE), foods, today, day)
  }
  const tap3 = (s: WeeklyFoodStatus, date: string) => weeklyFoodCheckAction("Pumpkin Seed", true, s, date)

  it("QA 1: 1, 2 and 3 of 3 with no prompt, and the fourth tap prompts", () => {
    const days = ["2026-09-06", "2026-09-07", "2026-09-08"]
    const saved: DoseLogDay[] = []
    days.forEach((d, i) => {
      const s = st(saved, d, i + 1, {})
      expect(tap3(s, d)).toEqual({ kind: "write" })
      saved.push(row(d, 1, { [P]: true }, false, i + 1))
      expect(st(saved, d, i + 1, { [P]: true }).perFood.get("Pumpkin Seed")?.count).toBe(i + 1)
    })
    const s = st(saved, "2026-09-09", 4, {})
    expect(s.perFood.get("Pumpkin Seed")?.met).toBe(true)
    expect(tap3(s, "2026-09-09")).toEqual({ kind: "confirm", message: "Already given Sun, Mon, Tue. Record another?" })
  })

  it("QA 2: behind on day 6 with one give, not before", () => {
    const saved = [row("2026-09-06", 1, { [P]: true }, false, 1)]
    expect(weeklyBehindLabel(st(saved, "2026-09-10", 5, {}).perFood.get("Pumpkin Seed")!)).toBeNull()
    expect(weeklyBehindLabel(st(saved, "2026-09-12", 7, {}).perFood.get("Pumpkin Seed")!)).toBe("Behind: 2 more needed, 1 day left")
  })

  it("QA 3: header counts foods at target out of foods with a target", () => {
    const saved = [row("2026-09-06", 1, { [K("Pine Nut")]: true }, false, 1)]
    const s = st(saved, "2026-09-07", 2, {})
    expect([s.givenCount, s.total]).toEqual([1, 2])
  })

  it("QA 4: group at target confirms with the weekday union; Record writes all; Cancel writes nothing", () => {
    const saved = [
      row("2026-09-06", 1, { [P]: true, [K("Pine Nut")]: true }, false, 1),
      row("2026-09-07", 1, { [P]: true }, false, 2),
      row("2026-09-08", 1, { [P]: true }, false, 3),
    ]
    const s = st(saved, "2026-09-09", 4, {})
    const action = weeklyGroupCheckKeys(["Pumpkin Seed", "Pine Nut"], {}, s, "2026-09-09")
    expect(action).toEqual({ kind: "confirm", keys: [P, K("Pine Nut")], message: "Already given Sun, Mon, Tue. Record another?" })
    const record = Object.fromEntries(action.keys.map(k => [k, true]))
    expect(st(saved, "2026-09-09", 4, record).perFood.get("Pine Nut")?.count).toBe(2)
    expect(st(saved, "2026-09-09", 4, {}).perFood.get("Pine Nut")?.count).toBe(1)
  })
})
