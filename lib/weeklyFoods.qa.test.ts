// QA scenarios for the Weekly Maintenance Foods tracker, generated from the
// BRIEF.md ticket's acceptance criteria and plans/PHASE-4-WEEKLY-FOODS.md
// Task 7's checklist. Each case replays the exact data the Today tab and
// DayEditor feed into getWeekWindow/getWeeklyFoodStatus.
import { describe, it, expect } from "vitest"
import { getWeekWindow, getWeeklyFoodStatus, formatGivenTag, classifyDoseLogDay, weeklyFoodCheckAction, weeklyGroupCheckKeys, weeklyBehindLabel, countsTowardRampDay, WeeklyFoodStatus } from "./schedule"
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

// Slice 1 QA gaps: permutations from the spec's Testing section not covered above.
describe("Slice 1 QA gaps", () => {
  const C = (name: string, cadence: WeeklyFood["cadence"]): WeeklyFood => ({ name, dose: 1, unit: "tsp", prepNote: null, cadence })
  const three = C("Chia", { kind: "minPerWeek", count: 3 })
  const one = C("Pine Nut", undefined)
  const max = C("Walnut Butter", { kind: "maxPerWeek", count: 2 })
  const cyc = C("Oat", { kind: "cycleDays", days: [1, 4] })
  const adHoc = C("Odd", { kind: "adHoc" })
  const foods = [three, one, max, cyc, adHoc]
  // 2026-09-06 Sun is treatment day 1 of week 1.
  const date = (day: number) => `2026-09-${String(5 + day).padStart(2, "0")}`
  const statusOn = (rows: DoseLogDay[], target: string, day: number, live: Record<string, boolean> = {}) => {
    const all = [...rows.filter(r => r.doseDate !== target), row(target, 1, live, false, day)]
    return getWeeklyFoodStatus(getWeekWindow(all, target, 1, CYCLE), foods, target, day)
  }
  const gave = (day: number, names: string[], prefix = "morning-weekly-") =>
    row(date(day), 1, Object.fromEntries(names.map(n => [`${prefix}${n}`, true])), false, day)

  describe("slack on days 1, 5, 6, 7 with and without a give today", () => {
    it.each([
      // [day, earlier give days, given today, expected slack]
      [1, [], false, 4],
      [1, [], true, 4],
      [5, [], false, 0],
      [5, [], true, 0],
      [5, [1], false, 1],
      [6, [1], false, 0],
      [6, [1], true, 0],
      [6, [], true, -1],
      [7, [1, 2], false, 0],
      [7, [1, 2], true, 0],
      [7, [1], false, -1],
      [7, [1], true, -1],
    ] as [number, number[], boolean, number][])("day %i, earlier %j, today %s -> slack %i", (day, earlier, today, slack) => {
      const s = statusOn(earlier.map(d => gave(d, ["Chia"])), date(day), day, today ? { [K("Chia")]: true } : {})
      expect(s.perFood.get("Chia")?.slack).toBe(slack)
      expect(weeklyBehindLabel(s.perFood.get("Chia")!) !== null).toBe(slack < 0)
    })
    it("day 6 with today's give but no earlier give reads 2 more needed, 1 day left", () => {
      const s = statusOn([], date(6), 6, { [K("Chia")]: true })
      expect(weeklyBehindLabel(s.perFood.get("Chia")!)).toBe("Behind: 2 more needed, 1 day left")
    })
    it("target 1 on day 7 with no give is not behind (one give still fits today)", () => {
      const c = statusOn([], date(7), 7).perFood.get("Pine Nut")!
      expect([c.slack, weeklyBehindLabel(c)]).toEqual([0, null])
    })
    it("a count above target is still met with no gives needed", () => {
      const s = statusOn([1, 2, 3, 4].map(d => gave(d, ["Chia"])), date(5), 5)
      expect(s.perFood.get("Chia")).toEqual({ count: 4, target: 3, met: true, slack: 3 })
    })
  })

  describe("frozen position: the same day number repeated", () => {
    // Position frozen on day 3 for 09-08, 09-09, 09-10.
    const rows = [gave(1, []), gave(2, []), row("2026-09-08", 1, { [K("Chia")]: true }, false, 3), row("2026-09-09", 1, {}, false, 3)]
    it("does not use up slack: still day 3, so 5 days available", () => {
      const s = statusOn(rows, "2026-09-10", 3)
      expect(s.perFood.get("Chia")).toEqual({ count: 1, target: 3, met: false, slack: 3 })
      expect(weeklyBehindLabel(s.perFood.get("Chia")!)).toBeNull()
    })
    it("the week stretches: gives on every frozen day count", () => {
      const r = rows.map(x => (x.doseDate === "2026-09-09" ? { ...x, checkedFoods: { [K("Chia")]: true } } : x))
      const s = statusOn(r, "2026-09-10", 3, { [K("Chia")]: true })
      expect(s.perFood.get("Chia")?.met).toBe(true)
    })
  })

  describe("max, cycle-day and ad hoc cadences behave as no target", () => {
    const rows = [gave(1, ["Walnut Butter", "Oat", "Odd"]), gave(2, ["Walnut Butter", "Oat", "Odd"])]
    it("are left out of M and never tinted or behind, even on day 7", () => {
      const s = statusOn(rows, date(7), 7)
      expect(s.total).toBe(2) // Chia and Pine Nut only
      for (const n of ["Walnut Butter", "Oat", "Odd"]) {
        expect(s.perFood.get(n)).toEqual({ count: 2, target: null, met: false, slack: null })
      }
    })
    it("never prompt on a repeat give", () => {
      const s = statusOn(rows, date(3), 3)
      for (const n of ["Walnut Butter", "Oat", "Odd"]) expect(weeklyFoodCheckAction(n, true, s, date(3))).toEqual({ kind: "write" })
    })
    it("a group with any such member never confirms; the member is recorded", () => {
      const s = statusOn([gave(1, ["Pine Nut", "Oat"])], date(3), 3)
      expect(weeklyGroupCheckKeys(["Pine Nut", "Oat"], {}, s, date(3))).toEqual({ kind: "write", keys: [K("Oat")], value: true })
    })
  })

  describe("target 1 vs 3 prompt thresholds", () => {
    it("target 1: second give prompts; target 3: second give does not", () => {
      const s = statusOn([gave(1, ["Chia", "Pine Nut"])], date(2), 2)
      expect(weeklyFoodCheckAction("Pine Nut", true, s, date(2))).toEqual({ kind: "confirm", message: "Already given Sun. Record another?" })
      expect(weeklyFoodCheckAction("Chia", true, s, date(2))).toEqual({ kind: "write" })
    })
    it("a give stored under a daily morning- or evening- key counts toward the prompt", () => {
      const s = statusOn([gave(1, ["Pine Nut"], "morning-"), gave(2, ["Chia"], "evening-")], date(3), 3)
      expect(weeklyFoodCheckAction("Pine Nut", true, s, date(3)).kind).toBe("confirm")
      expect(s.perFood.get("Chia")?.count).toBe(1)
    })
    it("medication keys never count toward the prompt or the count", () => {
      const s = statusOn([gave(1, ["Pine Nut"], "morning-med-"), gave(2, ["Pine Nut"], "evening-med-")], date(3), 3)
      expect(weeklyFoodCheckAction("Pine Nut", true, s, date(3))).toEqual({ kind: "write" })
      expect(s.perFood.get("Pine Nut")?.count).toBe(0)
    })
    it("failed load: a target 3 food at target writes without a prompt", () => {
      expect(weeklyFoodCheckAction("Chia", true, null, date(4))).toEqual({ kind: "write" })
    })
    it("record, uncheck, check again on the same day prompts again while at target", () => {
      const s = statusOn([gave(1, ["Pine Nut"])], date(2), 2, { [K("Pine Nut")]: false })
      expect(weeklyFoodCheckAction("Pine Nut", true, s, date(2)).kind).toBe("confirm")
    })
  })

  describe("groups with mixed targets", () => {
    it("some checked today, one member still below target and unchecked: records only that member", () => {
      const live = { [K("Chia")]: true }
      const s = statusOn([gave(1, ["Chia"])], date(2), 2, live)
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], live, s, date(2))).toEqual({ kind: "write", keys: [K("Pine Nut")], value: true })
    })
    it("target 3 member below target but checked today, target 1 member at target: removes today's give", () => {
      const live = { [K("Chia")]: true }
      const s = statusOn([gave(1, ["Chia", "Pine Nut"])], date(2), 2, live)
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], live, s, date(2))).toEqual({ kind: "write", keys: [K("Chia")], value: false })
    })
    it("all at target elsewhere, one checked today: removes, does not confirm", () => {
      const live = { [K("Pine Nut")]: true }
      const s = statusOn([1, 2, 3].map(d => gave(d, ["Chia"])).concat(gave(4, ["Pine Nut"])), date(5), 5, live)
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], live, s, date(5))).toEqual({ kind: "write", keys: [K("Pine Nut")], value: false })
    })
    it("all at target, none today: weekday union is sorted and de-duplicated across members", () => {
      const rows = [gave(3, ["Chia"]), gave(1, ["Chia", "Pine Nut"]), gave(2, ["Chia"])]
      const s = statusOn(rows, date(5), 5)
      expect(weeklyGroupCheckKeys(["Pine Nut", "Chia"], {}, s, date(5)))
        .toEqual({ kind: "confirm", keys: [K("Pine Nut"), K("Chia")], message: "Already given Sun, Mon, Tue. Record another?" })
    })
    it("failed load: every unchecked member is recorded, whatever its target", () => {
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut", "Odd"], {}, null, date(5)))
        .toEqual({ kind: "write", keys: [K("Chia"), K("Pine Nut"), K("Odd")], value: true })
    })
  })

  describe("Today, past day and DayEditor agree", () => {
    const fetched = [gave(1, ["Chia"]), gave(2, ["Chia"]), gave(3, ["Chia"]), row(date(4), 1, {}, false, 4)]
    it("the same week gives the same prompt from Today and from DayEditor", () => {
      const today = statusOn(fetched, date(4), 4)
      const entry = fetched[3]
      const rows = [...fetched.filter(r => r.doseDate !== entry.doseDate), { ...entry, checkedFoods: {} }]
      const editor = getWeeklyFoodStatus(getWeekWindow(rows, entry.doseDate, entry.week, CYCLE), foods, entry.doseDate, entry.day)
      expect(weeklyFoodCheckAction("Chia", true, today, date(4))).toEqual(weeklyFoodCheckAction("Chia", true, editor, date(4)))
      expect(weeklyFoodCheckAction("Chia", true, editor, date(4)).kind).toBe("confirm")
    })
    it("DayEditor on an earlier day counts later gives toward the target", () => {
      const rows = [row(date(1), 1, {}, false, 1), gave(2, ["Chia"]), gave(3, ["Chia"]), gave(4, ["Chia"])]
      const s = getWeeklyFoodStatus(getWeekWindow(rows, date(1), 1, CYCLE), foods, date(1), 1)
      expect(weeklyFoodCheckAction("Chia", true, s, date(1))).toEqual({ kind: "confirm", message: "Already given Mon, Tue, Wed. Record another?" })
      const two = rows.slice(0, 3)
      const s2 = getWeeklyFoodStatus(getWeekWindow(two, date(1), 1, CYCLE), foods, date(1), 1)
      expect(weeklyFoodCheckAction("Chia", true, s2, date(1))).toEqual({ kind: "write" })
    })
    it("a past-day edit counts toward the week seen from Today", () => {
      const edited = [gave(1, ["Chia"]), gave(2, [])]
      expect(statusOn(edited, date(3), 3).perFood.get("Chia")?.count).toBe(1)
      const after = [gave(1, ["Chia"]), gave(2, ["Chia"])]
      expect(statusOn(after, date(3), 3).perFood.get("Chia")?.count).toBe(2)
    })
  })
})

describe("Slice 1 QA gaps: ramp gate", () => {
  it("a weekly give alongside any other checked key still counts toward the ramp day", () => {
    expect(countsTowardRampDay({ [K("Sesame")]: true, "morning-Milk": true })).toBe(true)
    expect(countsTowardRampDay({ [K("Sesame")]: true, "morning-med-Cetirizine": true })).toBe(true)
    expect(countsTowardRampDay({ [K("Sesame")]: true, [K("Flax")]: true })).toBe(false)
  })
})
