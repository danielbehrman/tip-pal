# Weekly Maintenance Foods Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let families log weekly foods on any day(s) of the treatment week through an expandable "Weekly maintenance foods" row, with a derived, non-interactive "N of M this week" badge, instead of only on cycle Day 7.

**Architecture:** No schema change. A give is the existing `morning-weekly-<name>` key in that day's `dose_log.checked_foods`, written by the existing per-key save paths. Two pure functions in `lib/schedule.ts` derive the week window (`getWeekWindow`) and per-food gives (`getWeeklyFoodStatus`) from `dose_log` rows. A new `WeeklyFoodsSection` component renders it in the Today tab (via `MorningSection`) and in `DayEditor`.

**Tech Stack:** Next.js 16 (App Router, client components), React 19, TypeScript, Supabase JS, Vitest 4.

**Spec:** `docs/superpowers/specs/2026-10-13-weekly-foods-tracker-design.md`. **Ticket:** BRIEF.md backlog entry "Weekly Maintenance Foods tracker".

## Global Constraints

- No schema migration. No new tables, columns, or RPCs.
- No change to position, buffer, nightly finalization, `is_skipped`, or `recomputeFoodProgressFromHistory`.
- History decision (Project Owner, 2026-10-14): apply the new `classifyDoseLogDay` rule to all days. No cutoff date, no second rule.
- Groups are all weekly or all daily. Mixed groups are out of scope.
- "Given" is binary per food per day. No partial doses or dose amounts.
- The header badge has no checkbox shape and is never a check control.
- The done tint must differ by luminance as well as hue (Project Owner is protan colorblind). The "Given <weekday>" text tag is the primary signal.
- App name is "Tip Pal". No personal names in code.
- Do not push `main` or the feature branch. Commit on `feat/weekly-foods-tracker` only.
- Commit messages end with: `Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN`

## Architect decisions recorded in this plan

1. **Gap-fill rows are transparent to week boundaries.** Nightly gap-fill rows (`ensure_dose_log_day`) store a calendar-derived `week` that can disagree with the real treatment week after a skipped day (open BRIEF bug, "Nightly finalization's gap-fill rows record a calendar-derived week/day"). In `getWeekWindow`, a row that is synthetic (`isSyntheticGapTimestamp`) **and** has no weekly gives is skipped over: the walk steps past it and continues, so it never ends the run or splits a week. It is left out of the returned rows only because it has no gives to contribute. It is not a boundary. A synthetic row that *does* have weekly gives (a gap day later edited in DayEditor) keeps its recorded `week`. **Residual risk:** if that recorded week is wrong, those gives can land in the wrong week. DayEditor Save does not repair it: `updateDoseLogCheckedFoods` (`lib/supabase.ts:274-286`) writes only `checked_foods` and `is_skipped`, and the recompute at `components/DayEditor.tsx:237-257` writes only `treatment_food_progress` and `dose_state.current_week/current_day`, never the row's `week`. **Accepted by Project Owner 2026-10-14**, covered by QA item 16. Production snapshot at acceptance: 3 of 10 auto-filled rows in the real family's current cycle carry a `week` that disagrees with the treatment position (read-only count).
2. **Cycle boundary for archived days:** rows are kept on the same side of `cycleStartDate` as the target date, so DayEditor on a prior-cycle day still gets a window.
3. **Weekly food list:** status and rows always use the **current** schedule's `weeklyFoods` (`schedule` in the Today tab, `fallbackSchedule` in DayEditor), never a row's snapshot.
4. **Header tap:** the header row toggles expand/collapse only. The badge is a text pill.
5. **Repeat-give confirmation (amendment 2026-10-17, Project Owner decision on spec rule 5, option b).** Tasks 1 to 7 are built and committed. Tasks 8 to 10 add the confirmation. The prompt rule is pure (`lib/schedule.ts`) and applied inside `WeeklyFoodsSection`, so the Today tab and DayEditor share it with no caller changes. The sheet copies the History delete sheet (`app/history/page.tsx:208`), the app's only confirmation pattern, as a new `components/ui/ConfirmSheet.tsx`. History itself is not touched. Tasks 8 to 10 built 2026-11-03 (c35c90b, 2887917, ad3987b). Rule 10.3 resolved 2026-11-19: superseded by decision 7.

6. **Slice 1, per-food weekly targets (Project Owner, 2026-11-19).** Cadence is stored on each `WeeklyFood` inside `schedules.parsed_data` (no migration). Missing cadence means a target of 1, so stored schedules keep working. App code (`lib/cadence.ts`), not the model, turns the section header into a cadence. Weekly-section foods are maintenance: track only, never block. Tasks 8 to 10 stay on the branch and do not ship before Slice 1.
7. **Group confirmation (spec rule 12.3).** When every member is at target on other days and none is checked today, the group tap shows the single-food confirmation with the weekday union. Replaces the earlier "does nothing" proposal.
8. **Name-based give lookup.** A day counts as a give if `morning-weekly-<name>`, `morning-<name>` or `evening-<name>` is true. Medication keys never count. Each day counts once.
9. **Slack and the behind marker.** Slack = days still available (7 minus the viewed day's treatment day, plus 1 if not yet given that day) minus gives still needed. The marker shows on the Today tab only. ⚠️ GAP: Today-only is the Architect's proposal; needs Project Owner confirmation.
10. **Ad hoc group members.** A member with no target counts as below target, so a group tap records it silently. ⚠️ GAP: proposal, needs Project Owner confirmation.
11. **Ramp gate (L3).** `countsTowardRampDay(checkedFoods)` in `lib/schedule.ts`, true when any checked key does not start with `morning-weekly-`. Used at `app/daily/page.tsx:240`.

## File Structure

| File | Action | Responsibility |
|---|---|---|
| `lib/schedule.ts` | Modify | Add `WeeklyFoodStatus`, `getWeekWindow`, `getWeeklyFoodStatus`, `formatGivenTag`. Remove Day-7 weekly keys from `classifyDoseLogDay`. |
| `lib/schedule.test.ts` | Modify | Tests for the above and the trailing-edit Save case. |
| `lib/morningItems.ts` | Create | Pure `buildMorningItems` (daily only) and `buildWeeklyItems`. Moved out of `MorningSection.tsx` so they're testable without React. |
| `lib/morningItems.test.ts` | Create | Tests for both builders. |
| `components/ui/FoodCard.tsx` | Modify | Add `given` visual state. |
| `components/FoodItem.tsx` | Modify | Add `givenTag` prop. |
| `components/FoodGroupRow.tsx` | Modify | Add `givenTag` / `given` props. |
| `components/WeeklyFoodsSection.tsx` | Create | Collapsible section, badge, rows. |
| `components/MorningSection.tsx` | Modify | Drop Day-7 logic and `currentDay`. Use `lib/morningItems`. Add `weeklySection` slot. |
| `components/DailyView.tsx` | Modify | Compute weekly status for the viewed day. Render the section. |
| `app/daily/page.tsx` | Modify | Keep full fetched cycle rows in `cycleDays` state. |
| `components/DayEditor.tsx` | Modify | Drop Day-7 gating. Fetch week rows. Render the section. Include weekly rows in cross-category credit. |
| `components/ScheduleReview.tsx`, `components/NewCycleReview.tsx`, `app/edit-foods/page.tsx` | Modify | Copy: remove "Day 7". |

---

### Task 1: Week window and weekly status (pure functions)

**Files:**
- Modify: `lib/schedule.ts` (append after `classifyDoseLogDay`, before `MAX_BACK_DAYS`)
- Test: `lib/schedule.test.ts` (append at end; extend the import on line 2)

**Interfaces:**
- Consumes: `DoseLogDay`, `WeeklyFood` (`lib/types.ts`); existing `isSyntheticGapTimestamp`, `parseDateOnly`, `recomputeFoodProgressFromHistory`.
- Produces:
  - `interface WeeklyFoodStatus { givenDates: Map<string, string[]>; givenCount: number; total: number; allGiven: boolean }`
  - `getWeekWindow(rows: DoseLogDay[], targetDate: string, targetWeek: number, cycleStartDate: string): DoseLogDay[]`
  - `getWeeklyFoodStatus(windowRows: DoseLogDay[], weeklyFoods: WeeklyFood[]): WeeklyFoodStatus`
  - `formatGivenTag(dates: string[], targetDate: string | null): string | null`

- [ ] **Step 1: Write the failing tests**

In `lib/schedule.test.ts`, extend the line-2 import to add `getWeekWindow, getWeeklyFoodStatus, formatGivenTag`. Extend the line-3 import to add `WeeklyFood`. Append:

```ts
// --- Weekly maintenance foods -------------------------------------------

// Real (non-synthetic) row: completedAt is not noon UTC of its doseDate.
function wkRow(date: string, week: number, checked: Record<string, boolean> = {}, synthetic = false): DoseLogDay {
  return makeDoseLogDay({
    id: date,
    doseDate: date,
    week,
    day: 1,
    completedAt: synthetic ? `${date}T12:00:00.000Z` : `${date}T15:00:00.000Z`,
    checkedFoods: checked,
  })
}

const dates = (rows: DoseLogDay[]) => rows.map(r => r.doseDate)

const weeklyFoods: WeeklyFood[] = [
  { name: "Sesame", dose: 1, unit: "tsp", prepNote: null },
  { name: "Flax", dose: 1, unit: "tsp", prepNote: null },
  { name: "Hemp", dose: 1, unit: "tsp", prepNote: null },
]

describe("getWeekWindow", () => {
  const cycleStart = "2026-09-01"

  it("returns every row of a single week", () => {
    const rows = ["2026-09-01", "2026-09-02", "2026-09-03"].map(d => wkRow(d, 1))
    expect(dates(getWeekWindow(rows, "2026-09-02", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02", "2026-09-03"])
  })

  it("stops at the previous week going backward", () => {
    const rows = [wkRow("2026-09-07", 1), wkRow("2026-09-08", 2), wkRow("2026-09-09", 2)]
    expect(dates(getWeekWindow(rows, "2026-09-09", 2, cycleStart))).toEqual(["2026-09-08", "2026-09-09"])
  })

  it("stops at the next week going forward (past day in a past week)", () => {
    const rows = [wkRow("2026-09-06", 1), wkRow("2026-09-07", 1), wkRow("2026-09-08", 2)]
    expect(dates(getWeekWindow(rows, "2026-09-06", 1, cycleStart))).toEqual(["2026-09-06", "2026-09-07"])
  })

  it("stretches across a frozen week longer than 10 days", () => {
    const rows = Array.from({ length: 12 }, (_, i) => wkRow(`2026-09-${String(i + 1).padStart(2, "0")}`, 2))
    expect(getWeekWindow(rows, "2026-09-12", 2, cycleStart)).toHaveLength(12)
  })

  it("ignores calendar gaps between rows", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-04", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-04", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-04"])
  })

  it("excludes rows from before the current cycle", () => {
    const rows = [wkRow("2026-08-31", 1), wkRow("2026-09-01", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(["2026-09-01"])
  })

  it("keeps an archived target inside its own (prior) cycle", () => {
    const rows = [wkRow("2026-08-30", 1), wkRow("2026-08-31", 1), wkRow("2026-09-01", 1)]
    expect(dates(getWeekWindow(rows, "2026-08-31", 1, cycleStart))).toEqual(["2026-08-30", "2026-08-31"])
  })

  it("anchors where the target would sort when it has no row yet (Today before first tap)", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1)]
    expect(dates(getWeekWindow(rows, "2026-09-03", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })

  it("does not let a synthetic gap-fill row with a wrong week split the week", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 2, {}, true),
      wkRow("2026-09-03", 1),
    ]
    expect(dates(getWeekWindow(rows, "2026-09-03", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-03"])
  })

  it("skips over an ignored synthetic row in the middle of a week, in both walk directions", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 1),
      wkRow("2026-09-03", 2, {}, true), // ignored: synthetic, no gives, wrong week
      wkRow("2026-09-04", 1),
      wkRow("2026-09-05", 1, { "morning-weekly-Flax": true }),
      wkRow("2026-09-06", 2),
    ]
    const expected = ["2026-09-01", "2026-09-02", "2026-09-04", "2026-09-05"]
    // Backward walk from after the ignored row reaches the Day-1 give.
    expect(dates(getWeekWindow(rows, "2026-09-05", 1, cycleStart))).toEqual(expected)
    // Forward walk from before the ignored row reaches the later give.
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(expected)
    // The run still ends at the real week change.
    // Gives on both sides of the ignored row are counted together.
    const status = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-02", 1, cycleStart), weeklyFoods)
    expect(status.givenDates.get("Sesame")).toEqual(["2026-09-01"])
    expect(status.givenDates.get("Flax")).toEqual(["2026-09-05"])
  })

  it("keeps a synthetic row that has weekly gives, using its recorded week", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1, { "morning-weekly-Flax": true }, true)]
    expect(dates(getWeekWindow(rows, "2026-09-01", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })

  it("always keeps the target row even if it is synthetic with no gives", () => {
    const rows = [wkRow("2026-09-01", 1), wkRow("2026-09-02", 1, {}, true)]
    expect(dates(getWeekWindow(rows, "2026-09-02", 1, cycleStart))).toEqual(["2026-09-01", "2026-09-02"])
  })
})

describe("getWeeklyFoodStatus", () => {
  it("is all-given when foods are split across days", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-03", 1, { "morning-weekly-Flax": true }),
      wkRow("2026-09-04", 1, { "morning-weekly-Hemp": true }),
    ]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.allGiven).toBe(true)
    expect(s.givenCount).toBe(3)
    expect(s.total).toBe(3)
    expect(s.givenDates.get("Flax")).toEqual(["2026-09-03"])
  })

  it("stays given when unchecked on one day but given on another", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-02", 1, { "morning-weekly-Sesame": false }),
    ]
    expect(getWeeklyFoodStatus(rows, weeklyFoods).givenDates.get("Sesame")).toEqual(["2026-09-01"])
  })

  it("is not given when the sole give is unchecked", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Sesame": false })]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.givenDates.get("Sesame")).toEqual([])
    expect(s.allGiven).toBe(false)
  })

  it("is not all-given (and total 0) for an empty weekly list", () => {
    const s = getWeeklyFoodStatus([wkRow("2026-09-01", 1)], [])
    expect(s.total).toBe(0)
    expect(s.allGiven).toBe(false)
  })

  it("ignores keys for foods no longer in the schedule and counts newly added foods as not given", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Removed": true, "morning-weekly-Sesame": true, "morning-weekly-Flax": true })]
    const s = getWeeklyFoodStatus(rows, weeklyFoods)
    expect(s.givenDates.has("Removed")).toBe(false)
    expect(s.givenCount).toBe(2)
    expect(s.allGiven).toBe(false)
  })

  it("returns dates in ascending order", () => {
    const rows = [
      wkRow("2026-09-03", 1, { "morning-weekly-Sesame": true }),
      wkRow("2026-09-01", 1, { "morning-weekly-Sesame": true }),
    ]
    expect(getWeeklyFoodStatus(rows, weeklyFoods).givenDates.get("Sesame")).toEqual(["2026-09-01", "2026-09-03"])
  })
})

describe("formatGivenTag", () => {
  it("lists weekdays of other days, excluding the target", () => {
    // 2026-09-06 = Sun, 2026-09-08 = Tue, 2026-09-09 = Wed
    expect(formatGivenTag(["2026-09-06", "2026-09-08", "2026-09-09"], "2026-09-09")).toBe("Given Sun, Tue")
  })

  it("returns null when the only give is the target day", () => {
    expect(formatGivenTag(["2026-09-09"], "2026-09-09")).toBeNull()
  })

  it("returns null for no gives", () => {
    expect(formatGivenTag([], null)).toBeNull()
  })
})

describe("weekly gives across a trailing-edit Save", () => {
  it("keep their week window after food progress is recomputed from full history", () => {
    const schedule: ParsedSchedule = {
      ...classifierSchedule,
      weeklyFoods,
      treatmentFoods: [{ name: "Cashew", weeks: [
        { week: 1, dose: 1, unit: "ml", isFinal: false },
        { week: 2, dose: 2, unit: "ml", isFinal: false },
      ] }],
    }
    const rows = [
      ...["01", "02", "03", "04", "05", "06", "07"].map(d => wkRow(`2026-09-${d}`, 1, { "evening-Cashew": true })),
      wkRow("2026-09-08", 2, { "evening-Cashew": true, "morning-weekly-Sesame": true }),
      wkRow("2026-09-09", 2, { "morning-weekly-Flax": true }),
    ]
    const before = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-09", 2, "2026-09-01"), weeklyFoods)
    const snapshot = JSON.stringify(rows)

    const progress = new Map([["Cashew", makeFoodProgress({ foodName: "Cashew", week: 1, day: 1, completedDays: 0, anchorAt: "2026-08-31T00:00:00.000Z" })]])
    recomputeFoodProgressFromHistory(schedule, rows, progress, new Set())

    expect(JSON.stringify(rows)).toBe(snapshot)
    const after = getWeeklyFoodStatus(getWeekWindow(rows, "2026-09-09", 2, "2026-09-01"), weeklyFoods)
    expect([...after.givenDates]).toEqual([...before.givenDates])
    expect(after.givenDates.get("Sesame")).toEqual(["2026-09-08"])
    expect(after.givenDates.get("Flax")).toEqual(["2026-09-09"])
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/schedule.test.ts`
Expected: FAIL. `getWeekWindow` / `getWeeklyFoodStatus` / `formatGivenTag` are not exported.

- [ ] **Step 3: Implement**

In `lib/schedule.ts`, add `WeeklyFood` to the `./types` import on line 1. Insert after `classifyDoseLogDay`:

```ts
export interface WeeklyFoodStatus {
  /** Weekly food name → ascending dose_dates in the window with a give. */
  givenDates: Map<string, string[]>
  givenCount: number
  total: number
  /** Every schedule weekly food has ≥1 give. False for an empty list. */
  allGiven: boolean
}

function hasWeeklyGive(row: DoseLogDay): boolean {
  return Object.entries(row.checkedFoods).some(([key, val]) => val && key.startsWith("morning-weekly-"))
}

/**
 * The dose_log rows forming targetDate's treatment week: the maximal run of
 * consecutive rows (sorted by dose_date; calendar gaps ignored) around
 * targetDate whose `week` equals targetWeek. A new treatment week number is
 * the Day-1 reset. A frozen position just stretches the run.
 *
 * Rows are kept on the same side of cycleStartDate as targetDate.
 *
 * A synthetic gap-fill row (isSyntheticGapTimestamp) with no weekly gives is
 * skipped over, not treated as a boundary: the walk continues past it, so its
 * calendar-derived `week` (which can disagree with the real treatment week
 * after a skipped day) can never end or split the run. It is left out of the
 * result because it has no gives to contribute. The target row itself is
 * always kept.
 */
export function getWeekWindow(
  rows: DoseLogDay[],
  targetDate: string,
  targetWeek: number,
  cycleStartDate: string
): DoseLogDay[] {
  const targetInCycle = targetDate >= cycleStartDate
  const sorted = rows
    .filter(r => (r.doseDate >= cycleStartDate) === targetInCycle)
    .filter(r => r.doseDate === targetDate || !(isSyntheticGapTimestamp(r) && !hasWeeklyGive(r)))
    .sort((a, b) => (a.doseDate < b.doseDate ? -1 : a.doseDate > b.doseDate ? 1 : 0))

  let at = sorted.findIndex(r => r.doseDate >= targetDate)
  if (at === -1) at = sorted.length
  let lo = at
  let hi = sorted[at]?.doseDate === targetDate ? at + 1 : at
  while (lo > 0 && sorted[lo - 1].week === targetWeek) lo--
  while (hi < sorted.length && sorted[hi].week === targetWeek) hi++
  return sorted.slice(lo, hi)
}

export function getWeeklyFoodStatus(windowRows: DoseLogDay[], weeklyFoods: WeeklyFood[]): WeeklyFoodStatus {
  const givenDates = new Map<string, string[]>()
  for (const food of weeklyFoods) {
    const key = `morning-weekly-${food.name}`
    givenDates.set(food.name, windowRows.filter(r => r.checkedFoods[key]).map(r => r.doseDate).sort())
  }
  const givenCount = weeklyFoods.filter(f => (givenDates.get(f.name) ?? []).length > 0).length
  return {
    givenDates,
    givenCount,
    total: weeklyFoods.length,
    allGiven: weeklyFoods.length > 0 && givenCount === weeklyFoods.length,
  }
}

/** "Given Sun, Tue" for gives on days other than targetDate; null if none. */
export function formatGivenTag(dates: string[], targetDate: string | null): string | null {
  const others = dates.filter(d => d !== targetDate)
  if (others.length === 0) return null
  return "Given " + others.map(d => parseDateOnly(d).toLocaleDateString("en-US", { weekday: "short" })).join(", ")
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/schedule.test.ts`
Expected: PASS (all existing tests plus the new ones).

- [ ] **Step 5: Commit**

```bash
git add lib/schedule.ts lib/schedule.test.ts
git commit -m "feat(schedule): derive weekly food gives from the treatment week window

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 2: Weekly foods no longer affect day status

**Files:**
- Modify: `lib/schedule.ts` (`classifyDoseLogDay`, lines ~522-525)
- Test: `lib/schedule.test.ts` (append inside a new `describe`)

**Interfaces:**
- Consumes: `classifyDoseLogDay(entry, fallbackSchedule): DayStatus` (signature unchanged).
- Produces: same signature. `morning-weekly-*` keys are never considered.

- [ ] **Step 1: Write the failing test**

Append to `lib/schedule.test.ts`:

```ts
describe("classifyDoseLogDay — weekly foods", () => {
  const scheduleWithWeekly: ParsedSchedule = {
    ...classifierSchedule,
    weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null }],
  }
  const allDailyChecked = {
    "evening-Peanut Gelatin": true,
    "morning-Denatured Donkey Milk": true,
    "morning-med-Zyrtec": true,
    "morning-med-Flovent": true,
    "evening-med-Flovent": true,
  }

  it("is complete on Day 7 even when a weekly food is unchecked", () => {
    const entry = makeDoseLogDay({ day: 7, checkedFoods: allDailyChecked, scheduleSnapshot: scheduleWithWeekly })
    expect(classifyDoseLogDay(entry, scheduleWithWeekly)).toBe("complete")
  })

  it("is complete on a non-Day-7 day regardless of weekly keys", () => {
    const entry = makeDoseLogDay({ day: 3, checkedFoods: { ...allDailyChecked, "morning-weekly-Sesame": false }, scheduleSnapshot: scheduleWithWeekly })
    expect(classifyDoseLogDay(entry, scheduleWithWeekly)).toBe("complete")
  })
})
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run lib/schedule.test.ts -t "weekly foods"`
Expected: FAIL. The first case returns `"treatment-complete"`.

- [ ] **Step 3: Implement**

In `classifyDoseLogDay`, replace:

```ts
  const maintenanceKeys = [
    ...s.maintenanceFoods.map(f => `morning-${f.name}`),
    ...(entry.day === 7 ? s.weeklyFoods.map(f => `morning-weekly-${f.name}`) : []),
  ]
```

with:

```ts
  // Weekly foods are tracked per treatment week (getWeeklyFoodStatus), never
  // per day — they don't affect a day's status.
  const maintenanceKeys = s.maintenanceFoods.map(f => `morning-${f.name}`)
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/schedule.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add lib/schedule.ts lib/schedule.test.ts
git commit -m "fix(schedule): weekly foods no longer count toward day status

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 3: Item builders move to `lib/morningItems.ts`

**Files:**
- Create: `lib/morningItems.ts`
- Create: `lib/morningItems.test.ts`
- Modify: `components/MorningSection.tsx` (delete `MorningItem` type and `buildMorningItems`, lines ~20-87; import from lib; drop Day-7 logic)
- Modify: `components/DayEditor.tsx` (import path and call site, lines 31, 76-87; standalone item render)

**Interfaces:**
- Produces:
  - `type MorningItem = { type: "standalone"; food: MaintenanceFood; prefix: "morning" } | { type: "group"; group: FoodGroup; foods: Array<{ food: MaintenanceFood; prefix: "morning" }> }`
  - `type WeeklyItem = { type: "standalone"; food: WeeklyFood; prefix: "morning-weekly" } | { type: "group"; group: FoodGroup; foods: Array<{ food: WeeklyFood; prefix: "morning-weekly" }> }`
  - `buildMorningItems(maintenanceFoods: MaintenanceFood[], groups: FoodGroup[]): MorningItem[]`
  - `buildWeeklyItems(weeklyFoods: WeeklyFood[], groups: FoodGroup[]): WeeklyItem[]`

- [ ] **Step 1: Write the failing tests**

Create `lib/morningItems.test.ts`:

```ts
import { describe, it, expect } from "vitest"
import { buildMorningItems, buildWeeklyItems } from "./morningItems"
import { FoodGroup, MaintenanceFood, WeeklyFood } from "./types"

const milk: MaintenanceFood = { name: "Milk", dose: 60, unit: "ml", capped: false, prepNote: null }
const egg: MaintenanceFood = { name: "Egg", dose: 1, unit: "g", capped: false, prepNote: null }
const jam: MaintenanceFood = { name: "Jam", dose: 1, unit: "tsp", capped: false, prepNote: null }
const sesame: WeeklyFood = { name: "Sesame", dose: 1, unit: "tsp", prepNote: null }
const flax: WeeklyFood = { name: "Flax", dose: 1, unit: "tsp", prepNote: null }
const hemp: WeeklyFood = { name: "Hemp", dose: 1, unit: "tsp", prepNote: null }

const dailyGroup: FoodGroup = { id: "g-daily", name: "Breakfast", foodNames: ["Egg", "Jam"], sortOrder: 0 }
const weeklyGroup: FoodGroup = { id: "g-weekly", name: "Seeds", foodNames: ["Sesame", "Flax"], sortOrder: 1 }

describe("buildMorningItems", () => {
  it("emits daily standalone foods and daily groups only — never weekly foods or weekly groups", () => {
    const items = buildMorningItems([milk, egg, jam], [dailyGroup, weeklyGroup])
    expect(items).toEqual([
      { type: "standalone", food: milk, prefix: "morning" },
      { type: "group", group: dailyGroup, foods: [{ food: egg, prefix: "morning" }, { food: jam, prefix: "morning" }] },
    ])
  })
})

describe("buildWeeklyItems", () => {
  it("emits weekly standalone foods and weekly groups, in schedule order", () => {
    const items = buildWeeklyItems([sesame, hemp, flax], [dailyGroup, weeklyGroup])
    expect(items).toEqual([
      { type: "group", group: weeklyGroup, foods: [{ food: sesame, prefix: "morning-weekly" }, { food: flax, prefix: "morning-weekly" }] },
      { type: "standalone", food: hemp, prefix: "morning-weekly" },
    ])
  })

  it("returns nothing for an empty weekly list", () => {
    expect(buildWeeklyItems([], [weeklyGroup])).toEqual([])
  })
})
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run lib/morningItems.test.ts`
Expected: FAIL. Cannot resolve `./morningItems`.

- [ ] **Step 3: Implement `lib/morningItems.ts`**

```ts
import { FoodGroup, MaintenanceFood, WeeklyFood } from "./types"

type GroupedItem<F, P extends string> =
  | { type: "standalone"; food: F; prefix: P }
  | { type: "group"; group: FoodGroup; foods: Array<{ food: F; prefix: P }> }

export type MorningItem = GroupedItem<MaintenanceFood, "morning">
export type WeeklyItem = GroupedItem<WeeklyFood, "morning-weekly">

// A group is emitted once, at its first member's position in `foods`, with
// only the members present in `foods`. Groups are all-daily or all-weekly,
// so each group surfaces in exactly one of the two lists.
function buildGroupedItems<F extends { name: string }, P extends string>(
  foods: F[],
  groups: FoodGroup[],
  prefix: P
): GroupedItem<F, P>[] {
  const foodToGroup = new Map<string, FoodGroup>()
  for (const group of groups) {
    for (const name of group.foodNames) foodToGroup.set(name, group)
  }
  const emitted = new Set<string>()
  const items: GroupedItem<F, P>[] = []
  for (const food of foods) {
    const group = foodToGroup.get(food.name)
    if (!group) {
      items.push({ type: "standalone", food, prefix })
      continue
    }
    if (emitted.has(group.id)) continue
    emitted.add(group.id)
    const members = foods.filter(f => group.foodNames.includes(f.name)).map(f => ({ food: f, prefix }))
    items.push({ type: "group", group, foods: members })
  }
  return items
}

export function buildMorningItems(maintenanceFoods: MaintenanceFood[], groups: FoodGroup[]): MorningItem[] {
  return buildGroupedItems(maintenanceFoods, groups, "morning")
}

export function buildWeeklyItems(weeklyFoods: WeeklyFood[], groups: FoodGroup[]): WeeklyItem[] {
  return buildGroupedItems(weeklyFoods, groups, "morning-weekly")
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run lib/morningItems.test.ts`
Expected: PASS.

- [ ] **Step 5: Update `components/MorningSection.tsx`**

1. Delete the `MorningItem` type and the whole `buildMorningItems` function.
2. Imports become:

```ts
import type { ReactNode } from "react"
import { ParsedSchedule, FoodGroup, Medication, RampDoseOverride } from "@/lib/types"
import { getMedicationSessions } from "@/lib/schedule"
import { buildMorningItems } from "@/lib/morningItems"
import FoodItem from "./FoodItem"
import FoodGroupRow from "./FoodGroupRow"
import SectionHeader from "./ui/SectionHeader"
```

3. In `MorningSectionProps`, remove `currentDay: number` and add:

```ts
  /** Rendered after the daily maintenance foods, before morning meds. */
  weeklySection?: ReactNode
```

4. In the component signature, remove `currentDay` and add `weeklySection`. Replace:

```ts
  const showWeekly = currentDay === 7
  const items = buildMorningItems(
    schedule.maintenanceFoods,
    schedule.weeklyFoods,
    showWeekly,
    foodGroups
  )
```

with:

```ts
  const items = buildMorningItems(schedule.maintenanceFoods, foodGroups)
```

5. In the standalone branch, delete `const isWeekly = item.type === "weekly"`. Change `const rampOverride = item.type === "standalone" ? maintenanceRampOverrides.get(item.food.name) : undefined` to `const rampOverride = maintenanceRampOverrides.get(item.food.name)`. Change `capped={"capped" in item.food ? item.food.capped : false}` to `capped={item.food.capped}`. Change `isWeekly={isWeekly}` to `isWeekly={false}`.
6. Insert `{weeklySection}` immediately after the closing `})}` of `items.map(...)` and before `{morningMeds.map(...)`.

- [ ] **Step 6: Update `components/DayEditor.tsx`**

1. Replace line 31 with `import { buildMorningItems, MorningItem } from "@/lib/morningItems"`.
2. Replace the `maintenanceRows` declaration and the `morningItems` line with:

```ts
  const maintenanceRows: Row[] = s.maintenanceFoods.map(f => ({
    key: `morning-${f.name}`, name: f.name, dose: f.dose, unit: f.unit, session: "morning" as const, isEdgeFood: false,
  }))
  const morningItems: MorningItem[] = buildMorningItems(s.maintenanceFoods, foodGroups)
```

3. In the Maintenance render's standalone branch, delete `const isWeekly = item.type === "weekly"`. Change `capped={"capped" in item.food ? item.food.capped : false}` to `capped={item.food.capped}` and `isWeekly={isWeekly}` to `isWeekly={false}`.

- [ ] **Step 7: Update the `MorningSection` caller so the build stays green**

In `components/DailyView.tsx`, delete the `currentDay={viewDay}` prop from `<MorningSection ...>`. If `viewDay` is then unused, delete its declaration (line ~153).

- [ ] **Step 8: Typecheck and run all tests**

Run: `npx tsc --noEmit && npx vitest run`
Expected: no type errors. All tests PASS.

- [ ] **Step 9: Commit**

```bash
git add lib/morningItems.ts lib/morningItems.test.ts components/MorningSection.tsx components/DayEditor.tsx components/DailyView.tsx
git commit -m "refactor(morning): move item builders to lib, drop Day-7 weekly gating

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

Note: between this commit and Task 5, weekly foods are not shown anywhere in the Today tab. This is expected mid-branch. The branch is not shipped until Task 7.

---

### Task 4: `WeeklyFoodsSection` component and "given" visual state

**Files:**
- Modify: `components/ui/FoodCard.tsx`
- Modify: `components/FoodItem.tsx`
- Modify: `components/FoodGroupRow.tsx`
- Create: `components/WeeklyFoodsSection.tsx`

**Interfaces:**
- Consumes: `WeeklyFoodStatus`, `formatGivenTag` (Task 1); `buildWeeklyItems` (Task 3).
- Produces:
  - `FoodCard` prop `given?: boolean`
  - `FoodItem` prop `givenTag?: string`
  - `FoodGroupRow` props `givenTag?: string`, `given?: boolean`
  - `export type WeeklySectionStatus = { kind: "ok"; status: WeeklyFoodStatus } | { kind: "error" } | { kind: "none" }`
  - `default WeeklyFoodsSection(props: { weeklyFoods: WeeklyFood[]; foodGroups: FoodGroup[]; checkedFoods: Record<string, boolean>; targetDate: string | null; status: WeeklySectionStatus; disabled: boolean; onCheck: (key: string, val: boolean) => void })`

No component test harness exists in this repo (vitest runs `lib/` only, no jsdom). This task is verified by `tsc` plus the QA checklist in Task 7.

- [ ] **Step 1: `FoodCard` given state**

In `components/ui/FoodCard.tsx`, add `given?: boolean` to `FoodCardProps` and to the destructured params. After `defaultStyle`, add:

```ts
  // Given earlier this week. A darker, thicker border and a darker background
  // than the default white card, so it differs by luminance, not only hue.
  const givenStyle: React.CSSProperties = {
    borderWidth: "1.5px",
    borderStyle: "solid",
    borderColor: "var(--color-primary-mid)",
  }
```

Replace the two selection lines with:

```ts
  const inlineStyle = partial ? partialStyle : checked ? checkedStyle : given ? givenStyle : defaultStyle
  const bgClass = partial ? "bg-white" : checked ? SESSION_CHECKED_STYLES[session] : given ? "bg-[var(--color-bg-secondary)]" : SESSION_DEFAULT_STYLES[session]
```

- [ ] **Step 2: `FoodItem` givenTag**

In `components/FoodItem.tsx`, add `givenTag?: string` to `FoodItemProps` and the destructured params. Change `<FoodCard checked={checked} session={session}>` to `<FoodCard checked={checked} session={session} given={!!givenTag}>`. Directly after the dose/prep `<p>` (before `{lockedHint && ...}`), add:

```tsx
          {givenTag && (
            <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-primary-mid)", marginTop: 2 }}>
              ✓ {givenTag}
            </p>
          )}
```

- [ ] **Step 3: `FoodGroupRow` givenTag / given**

In `components/FoodGroupRow.tsx`, add to the props interface:

```ts
  /** "Given Sun" text for gives on other days this week. */
  givenTag?: string
  /** Every member already given on another day this week. Drives the tint. */
  given?: boolean
```

Add `givenTag` and `given = false` to the destructured params. Change the group `<FoodCard ...>` to `<FoodCard checked={allChecked} session="morning" partial={someChecked} given={given}>`. Directly after the `memberLabel` `<p>`, add:

```tsx
            {givenTag && (
              <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-primary-mid)", marginTop: 2 }}>
                ✓ {givenTag}
              </p>
            )}
```

- [ ] **Step 4: Create `components/WeeklyFoodsSection.tsx`**

```tsx
"use client"

import { useState } from "react"
import { FoodGroup, WeeklyFood } from "@/lib/types"
import { WeeklyFoodStatus, formatGivenTag } from "@/lib/schedule"
import { buildWeeklyItems } from "@/lib/morningItems"
import FoodItem from "./FoodItem"
import FoodGroupRow from "./FoodGroupRow"

export type WeeklySectionStatus =
  | { kind: "ok"; status: WeeklyFoodStatus }
  | { kind: "error" }
  | { kind: "none" }

interface WeeklyFoodsSectionProps {
  weeklyFoods: WeeklyFood[]
  foodGroups: FoodGroup[]
  /** The target day's own checks. A box means "given today". */
  checkedFoods: Record<string, boolean>
  /** The day being shown. Null for the Upcoming preview. */
  targetDate: string | null
  status: WeeklySectionStatus
  disabled: boolean
  onCheck: (key: string, val: boolean) => void
}

export default function WeeklyFoodsSection({
  weeklyFoods,
  foodGroups,
  checkedFoods,
  targetDate,
  status,
  disabled,
  onCheck,
}: WeeklyFoodsSectionProps) {
  const [expanded, setExpanded] = useState(false)
  if (weeklyFoods.length === 0) return null

  const items = buildWeeklyItems(weeklyFoods, foodGroups)
  const s = status.kind === "ok" ? status.status : null
  const done = !!s?.allGiven

  function givenElsewhere(name: string): string[] {
    return (s?.givenDates.get(name) ?? []).filter(d => d !== targetDate)
  }

  return (
    <div className="mb-[7px]">
      {/* Header: expand/collapse only. The badge is derived and never a control. */}
      <button
        type="button"
        onClick={() => setExpanded(e => !e)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-2 rounded-[14px] px-3 py-[10px] text-left"
        style={{
          background: done ? "var(--color-bg-secondary)" : "#fff",
          border: done ? "1.5px solid var(--color-primary-mid)" : "0.5px solid var(--color-primary-border)",
        }}
      >
        <span className="font-medium" style={{ fontSize: 15, color: "var(--color-text-primary)" }}>
          Weekly maintenance foods
        </span>
        <span className="flex items-center gap-2 flex-shrink-0">
          {s && (
            <span
              className="font-semibold"
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 999,
                background: done ? "var(--color-primary-mid)" : "var(--color-bg-secondary)",
                color: done ? "#fff" : "var(--color-primary-mid)",
              }}
            >
              {s.givenCount} of {s.total} this week{done ? " · Done" : ""}
            </span>
          )}
          {status.kind === "error" && (
            <span style={{ fontSize: 11, color: "var(--color-text-muted)" }}>Couldn&apos;t load this week</span>
          )}
          <svg width="10" height="6" viewBox="0 0 10 6" fill="none" aria-hidden="true">
            <path
              d={expanded ? "M1 5L5 1L9 5" : "M1 1L5 5L9 1"}
              stroke="var(--color-text-muted)"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {expanded && (
        <div className="ml-4 mt-[7px]">
          {items.map(item => {
            if (item.type === "group") {
              const names = item.foods.map(({ food }) => food.name)
              const dates = [...new Set(names.flatMap(givenElsewhere))].sort()
              return (
                <FoodGroupRow
                  key={`weekly-group-${item.group.id}`}
                  group={item.group}
                  foods={item.foods}
                  checkedFoods={checkedFoods}
                  disabled={disabled}
                  onCheck={onCheck}
                  givenTag={formatGivenTag(dates, targetDate) ?? undefined}
                  given={names.every(n => givenElsewhere(n).length > 0)}
                />
              )
            }
            const key = `${item.prefix}-${item.food.name}`
            return (
              <FoodItem
                key={key}
                name={item.food.name}
                dose={item.food.dose}
                unit={item.food.unit}
                prepNote={item.food.prepNote ?? null}
                capped={false}
                session="morning"
                isWeekly
                checked={!!checkedFoods[key]}
                disabled={disabled}
                onChange={val => onCheck(key, val)}
                givenTag={formatGivenTag(givenElsewhere(item.food.name), targetDate) ?? undefined}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add components/ui/FoodCard.tsx components/FoodItem.tsx components/FoodGroupRow.tsx components/WeeklyFoodsSection.tsx
git commit -m "feat(ui): WeeklyFoodsSection with week badge and given-earlier state

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 5: Today tab wiring

**Files:**
- Modify: `app/daily/page.tsx` (state ~line 49; load effect ~148-326; `<DailyView>` props ~398)
- Modify: `components/DailyView.tsx` (props; status computation after `viewChecked`; `<MorningSection>` render)

**Interfaces:**
- Consumes: `getWeekWindow`, `getWeeklyFoodStatus` (Task 1); `WeeklyFoodsSection`, `WeeklySectionStatus` (Task 4); `MorningSection` `weeklySection` slot (Task 3).
- Produces: `DailyView` prop `cycleDays: DoseLogDay[] | null`. `null` means the fetch failed.

- [ ] **Step 1: `app/daily/page.tsx`: keep the full cycle rows**

1. After the `pastDays` state declaration, add:

```ts
  // Every dose_log row fetched for this cycle (up to 60 days back), for the
  // weekly-foods week window — a frozen week can outlast the 10-day pastDays
  // slice. null = the fetch failed; the weekly section shows an error state
  // instead of a false status.
  const [cycleDays, setCycleDays] = useState<DoseLogDay[] | null>([])
```

2. Next to `const finalPastDays = new Map<string, DoseLogDay>()` (~line 148), add `let finalCycleDays: DoseLogDay[] | null = []`.
3. Change the existing `if (!existingFetchFailed) { ... }` block that fills `finalPastDays` (~line 295) to:

```ts
          if (!existingFetchFailed) {
            finalCycleDays = [...existingDays]
            const earliestReachable = addDays(todayDateString(), -MAX_BACK_DAYS)
            for (const entry of existingDays) {
              if (entry.doseDate >= earliestReachable) finalPastDays.set(entry.doseDate, entry)
            }
          } else {
            finalCycleDays = null
          }
```

4. Next to `setPastDays(finalPastDays)`, add `setCycleDays(finalCycleDays)`.
5. On `<DailyView ...>`, add `cycleDays={cycleDays}` after `pastDays={pastDays}`.

- [ ] **Step 2: `components/DailyView.tsx`: compute and render**

1. Imports: add `getWeekWindow, getWeeklyFoodStatus` to the `@/lib/schedule` import. Add `import WeeklyFoodsSection, { WeeklySectionStatus } from "./WeeklyFoodsSection"`.
2. In `DailyViewProps`, after `pastDays`, add:

```ts
  /** All fetched rows for this cycle (for the weekly week window). null = fetch failed. */
  cycleDays: DoseLogDay[] | null
```

Add `cycleDays,` to the destructured params after `pastDays,`.
3. After the `viewMaintenanceOverrides` line, add:

```ts
  // Weekly foods: today overlays its live checks onto the fetched rows (which
  // stop at yesterday); a past day uses its own row's week; Upcoming has no status.
  let weeklyStatus: WeeklySectionStatus = { kind: "none" }
  if (view.kind !== "upcoming") {
    if (cycleDays === null) {
      weeklyStatus = { kind: "error" }
    } else {
      const targetWeek = view.kind === "today" ? treatmentAnchor.week : pastEntry?.week
      if (targetWeek !== undefined) {
        const rows: DoseLogDay[] = view.kind === "today"
          ? [
              ...cycleDays.filter(d => d.doseDate !== today),
              {
                id: "today",
                week: treatmentAnchor.week,
                day: treatmentAnchor.day,
                completedAt: new Date().toISOString(),
                doseDate: today,
                rampFinalized: false,
                checkedFoods,
                scheduleSnapshot: schedule,
                morningSkipped: false,
                eveningSkipped: false,
              },
            ]
          : cycleDays
        const weekWindow = getWeekWindow(rows, view.date, targetWeek, cycleStartDate)
        weeklyStatus = { kind: "ok", status: getWeeklyFoodStatus(weekWindow, schedule.weeklyFoods) }
      }
    }
  }
```

4. On `<MorningSection ...>`, add:

```tsx
                weeklySection={
                  <WeeklyFoodsSection
                    weeklyFoods={schedule.weeklyFoods}
                    foodGroups={foodGroups}
                    checkedFoods={viewChecked}
                    targetDate={view.kind === "upcoming" ? null : view.date}
                    status={weeklyStatus}
                    disabled={isFutureDay || isPastDay}
                    onCheck={handleCheck}
                  />
                }
```

- [ ] **Step 3: Typecheck and run all tests**

Run: `npx tsc --noEmit && npx vitest run`
Expected: no type errors. All tests PASS.

- [ ] **Step 4: Commit**

```bash
git add app/daily/page.tsx components/DailyView.tsx
git commit -m "feat(daily): weekly maintenance foods section on every Today-tab day

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 6: DayEditor wiring and copy

**Files:**
- Modify: `components/DayEditor.tsx`
- Modify: `components/ScheduleReview.tsx:84`, `components/NewCycleReview.tsx:94`, `app/edit-foods/page.tsx:174`

**Interfaces:**
- Consumes: `getWeekWindow`, `getWeeklyFoodStatus`, `addDays` (`lib/schedule`); `fetchDoseState`, `fetchDoseLogDaysInRange` (already imported); `WeeklyFoodsSection`, `WeeklySectionStatus` (Task 4).
- Produces: nothing new. DayEditor's public props are unchanged.

- [ ] **Step 1: Imports**

Add `getWeekWindow, getWeeklyFoodStatus, addDays,` to the `@/lib/schedule` import. Add `import WeeklyFoodsSection, { WeeklySectionStatus } from "./WeeklyFoodsSection"`.

- [ ] **Step 2: Fetch the week's rows on open**

After the existing `useEffect(() => { setDraft(entry.checkedFoods) ... }, [entry.id])`, add:

```ts
  // ±60 days covers any realistic stretched week, both directions (a past
  // day's week can continue after it). cycleStartDate bounds the window.
  const [weekRows, setWeekRows] = useState<{ rows: DoseLogDay[]; cycleStartDate: string } | "error" | null>(null)
  useEffect(() => {
    let cancelled = false
    setWeekRows(null)
    Promise.all([
      fetchDoseState(),
      fetchDoseLogDaysInRange(addDays(entry.doseDate, -60), addDays(entry.doseDate, 60)),
    ])
      .then(([ds, rows]) => {
        if (!cancelled) setWeekRows(ds ? { rows, cycleStartDate: ds.cycleStartDate } : "error")
      })
      .catch(() => {
        if (!cancelled) setWeekRows("error")
      })
    return () => { cancelled = true }
  }, [entry.id, entry.doseDate])
```

- [ ] **Step 3: Compute status and weekly rows for credit**

After the `treatmentRows` declaration, add:

```ts
  // Weekly gives use the current schedule's weekly list (same as the Today tab).
  const weeklyRows: Row[] = fallbackSchedule.weeklyFoods.map(f => ({
    key: `morning-weekly-${f.name}`, name: f.name, dose: f.dose, unit: f.unit, session: "morning" as const, isEdgeFood: false,
  }))

  let weeklyStatus: WeeklySectionStatus = { kind: "none" }
  if (weekRows === "error") {
    weeklyStatus = { kind: "error" }
  } else if (weekRows) {
    const rows = [...weekRows.rows.filter(r => r.doseDate !== entry.doseDate), { ...entry, checkedFoods: draft }]
    const weekWindow = getWeekWindow(rows, entry.doseDate, entry.week, weekRows.cycleStartDate)
    weeklyStatus = { kind: "ok", status: getWeeklyFoodStatus(weekWindow, fallbackSchedule.weeklyFoods) }
  }
```

In `commitSave`, change `const allRows = [...maintenanceRows, ...treatmentRows, ...medicationRows]` to `const allRows = [...maintenanceRows, ...weeklyRows, ...treatmentRows, ...medicationRows]`. `isSkipped` is unchanged (treatment rows only).

- [ ] **Step 4: Render**

In the Maintenance block, directly after the closing `})}` of `morningItems.map(...)` and inside the same `flex flex-col gap-2` div, add:

```tsx
            <WeeklyFoodsSection
              weeklyFoods={fallbackSchedule.weeklyFoods}
              foodGroups={foodGroups}
              checkedFoods={draft}
              targetDate={entry.doseDate}
              status={weeklyStatus}
              disabled={!editing}
              onCheck={toggle}
            />
```

- [ ] **Step 5: Copy**

- `components/ScheduleReview.tsx:84` and `components/NewCycleReview.tsx:94`: `Morning (weekly — Day 7 only)` → `Morning (weekly)`
- `app/edit-foods/page.tsx:174`: `Weekly foods (Day 7)` → `Weekly foods`
- Do **not** change `app/api/parse-schedule/route.ts` (spec: parser prompt unchanged).

- [ ] **Step 6: Typecheck and run all tests**

Run: `npx tsc --noEmit && npx vitest run`
Expected: no type errors. All tests PASS.

- [ ] **Step 7: Commit**

```bash
git add components/DayEditor.tsx components/ScheduleReview.tsx components/NewCycleReview.tsx app/edit-foods/page.tsx
git commit -m "feat(day-editor): weekly foods section editable for any day in the week

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 7: Verification (Reviewer + QA gate input)

**Files:** none modified unless a check fails. A failure routes back to the owning task.

- [ ] **Step 1: Full automated checks**

Run: `npx vitest run && npx tsc --noEmit && npm run build`
Expected: all tests pass, no type errors, build succeeds.

- [ ] **Step 2: Confirm no Day-7 weekly gating remains**

Run: `grep -rn "day === 7\|currentDay === 7\|Day 7 only\|(Day 7)" app components lib --include="*.ts" --include="*.tsx" | grep -v "\.test\."`
Expected: no matches in weekly-food code. Matches in buffer/projection comments in `lib/schedule.ts` are unrelated and acceptable.

- [ ] **Step 3: Manual QA checklist (run on `npm run dev` against a test family, never production data)**

Each item is pass/fail:
1. Today, weekly foods exist: the section shows collapsed, with "0 of M this week".
2. Expand, check all foods today: badge "M of M this week · Done" with a dark fill.
3. Split: check Sesame on day A, Flax on day B, Hemp on day C (use DayEditor for past days). Done appears only once the last is given.
4. On a later day, the earlier-given food shows "✓ Given <weekday>" plus a darker card and border. Its box is empty.
5. Tap that food on the later day: a second give is recorded. Uncheck it again: it stays "Given <weekday>" and the badge doesn't drop.
6. Uncheck a food's sole give (in DayEditor for that day): the badge count drops and Done clears.
7. Weekly group: checking the group gives every member today. Unchecking removes only today's gives.
8. Week rollover: on the first Day-1 row of the next treatment week, the badge resets to 0.
9. Frozen week (reaction ramp or skipped days): gives from more than 10 days back in the same week still count.
10. Today-tab past day (read-only): the section shows that day's week status. Boxes are disabled.
11. Upcoming preview: the section shows with no badge. Boxes are disabled.
12. Fetch failure (simulate offline before load): "Couldn't load this week" shows, with no false badge.
13. History calendar: a Day-7 day with all daily items checked shows as complete (circled ✓) whether or not weekly foods were checked.
14. Trailing-edit Save in DayEditor that changes treatment position: weekly gives stay in the same week afterward.
15. Protan check: the done header and the given-earlier card are distinguishable in grayscale (screenshot, desaturate). Project Owner confirms at UI sign-off.
16. Accepted gap (Architect decision 1), test family only: on an auto-filled day whose stored `week` differs from the real treatment week, check a weekly food in DayEditor and Save. Expected and accepted: the give counts toward the row's stored week, not the real one, and the row's `week` is unchanged after Save. Record the observed result. This item passes if the behavior matches this description. It documents the gap and is not a fix.
17. Repeat-give prompt, Today tab: a food given on an earlier day this week, checked today, shows "Already given <weekdays>. Record another?". Cancel leaves the box empty, and a reload shows no give for today (nothing written).
18. Record adds today's give: the box is checked and the tag, seen from a later day, lists both days (for example "Given Sun, Tue").
19. Same as 17 and 18 in DayEditor (Edit mode, then Save). Cancel leaves the draft unchanged.
20. Group behavior: with one member given earlier this week, tapping the group checkbox records only the other members, with no prompt. Tapping a member that was given earlier inside the expanded group prompts. First give of the week and unchecking never prompt.
21. Dialog accessibility: VoiceOver announces the message when the sheet opens; focus lands on Cancel; Escape (hardware keyboard) and a backdrop tap cancel; focus returns to the checkbox. On a phone, the sheet sits above the home indicator and both buttons are easy to tap.

- [ ] **Step 4: Update BRIEF.md Current Status** (per CLAUDE.md) and commit.

---

### Task 8: Repeat-give prompt logic (pure functions)

**Files:**
- Modify: `lib/schedule.ts` (after `formatGivenTag`)
- Test: `lib/schedule.test.ts` (extend the line-2 import; append)

**Interfaces:**
- Consumes: `WeeklyFoodStatus` (Task 1).
- Produces:
  - `formatWeekdays(dates: string[]): string | null` ("Sun, Tue"; null for none). `formatGivenTag` is rewritten to use it, same output.
  - `type WeeklyCheckAction = { kind: "write" } | { kind: "confirm"; message: string }`
  - `weeklyFoodCheckAction(foodName: string, value: boolean, status: WeeklyFoodStatus | null, targetDate: string | null): WeeklyCheckAction`
  - `weeklyGroupCheckKeys(foodNames: string[], checkedFoods: Record<string, boolean>, status: WeeklyFoodStatus | null, targetDate: string | null): { keys: string[]; value: boolean }`

- [ ] **Step 1: Write the failing tests**

Extend the line-2 import with `weeklyFoodCheckAction, weeklyGroupCheckKeys`. Append:

```ts
describe("repeat-give prompt", () => {
  // 2026-09-06 = Sun, 2026-09-08 = Tue, 2026-09-09 = Wed
  const status = (given: Record<string, string[]>) =>
    getWeeklyFoodStatus(
      Object.entries(given).flatMap(([name, ds]) => ds.map(d => wkRow(d, 1, { [`morning-weekly-${name}`]: true }))),
      weeklyFoods
    )

  it("first give of the week writes with no prompt", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({}), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("a second give prompts with the other days' weekdays", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({ Sesame: ["2026-09-06", "2026-09-08"] }), "2026-09-09"))
      .toEqual({ kind: "confirm", message: "Already given Sun, Tue. Record another?" })
  })

  it("a give only on the target day itself does not prompt", () => {
    expect(weeklyFoodCheckAction("Sesame", true, status({ Sesame: ["2026-09-09"] }), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("unchecking never prompts", () => {
    expect(weeklyFoodCheckAction("Sesame", false, status({ Sesame: ["2026-09-06"] }), "2026-09-09")).toEqual({ kind: "write" })
  })

  it("writes without a prompt when the week failed to load", () => {
    expect(weeklyFoodCheckAction("Sesame", true, null, "2026-09-09")).toEqual({ kind: "write" })
  })

  it("group with none given records every member", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({}), "2026-09-09"))
      .toEqual({ keys: ["morning-weekly-Sesame", "morning-weekly-Flax"], value: true })
  })

  it("group with some members given records only the others", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({ Sesame: ["2026-09-06"] }), "2026-09-09"))
      .toEqual({ keys: ["morning-weekly-Flax"], value: true })
  })

  it("group with nothing left to record and a member checked today removes today's gives", () => {
    const today = { "morning-weekly-Flax": true }
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], today, status({ Sesame: ["2026-09-06"], Flax: ["2026-09-09"] }), "2026-09-09"))
      .toEqual({ keys: ["morning-weekly-Flax"], value: false })
  })

  it("group with every member given elsewhere and none today does nothing", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({ Sesame: ["2026-09-06"], Flax: ["2026-09-08"] }), "2026-09-09"))
      .toEqual({ keys: [], value: true })
  })

  it("group records every unchecked member when the week failed to load", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], { "morning-weekly-Sesame": true }, null, "2026-09-09"))
      .toEqual({ keys: ["morning-weekly-Flax"], value: true })
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npx vitest run lib/schedule.test.ts -t "repeat-give"`
Expected: FAIL, functions not exported.

- [ ] **Step 3: Implement**

Replace `formatGivenTag` with:

```ts
/** "Sun, Tue" for the given dose dates; null if none. */
export function formatWeekdays(dates: string[]): string | null {
  if (dates.length === 0) return null
  return dates.map(d => parseDateOnly(d).toLocaleDateString("en-US", { weekday: "short" })).join(", ")
}

/** "Given Sun, Tue" for gives on days other than targetDate; null if none. */
export function formatGivenTag(dates: string[], targetDate: string | null): string | null {
  const days = formatWeekdays(dates.filter(d => d !== targetDate))
  return days ? `Given ${days}` : null
}

export type WeeklyCheckAction = { kind: "write" } | { kind: "confirm"; message: string }

/**
 * Spec rule 5: adding a give to a weekly food that already has a give on
 * another day of the week asks first. The first give, any uncheck, and a
 * week that failed to load (status null) write straight through.
 */
export function weeklyFoodCheckAction(
  foodName: string,
  value: boolean,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): WeeklyCheckAction {
  if (!value || !status) return { kind: "write" }
  const days = formatWeekdays((status.givenDates.get(foodName) ?? []).filter(d => d !== targetDate))
  return days ? { kind: "confirm", message: `Already given ${days}. Record another?` } : { kind: "write" }
}

/**
 * Spec rule 10: a weekly group tap never prompts. It records today's give
 * for members with no give this week; with nothing left to record it
 * removes today's gives; if every member was given on another day and none
 * today it does nothing.
 */
export function weeklyGroupCheckKeys(
  foodNames: string[],
  checkedFoods: Record<string, boolean>,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): { keys: string[]; value: boolean } {
  const key = (name: string) => `morning-weekly-${name}`
  const givenElsewhere = (name: string) =>
    (status?.givenDates.get(name) ?? []).some(d => d !== targetDate)
  const toRecord = foodNames.filter(n => !checkedFoods[key(n)] && !givenElsewhere(n))
  if (toRecord.length > 0) return { keys: toRecord.map(key), value: true }
  const checkedToday = foodNames.filter(n => checkedFoods[key(n)])
  if (checkedToday.length > 0) return { keys: checkedToday.map(key), value: false }
  return { keys: [], value: true }
}
```

- [ ] **Step 4: Run all tests**

Run: `npx vitest run`
Expected: PASS, including the existing `formatGivenTag` tests.

- [ ] **Step 5: Commit**

```bash
git add lib/schedule.ts lib/schedule.test.ts
git commit -m "feat(schedule): repeat-give prompt rule for weekly foods and groups

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 9: `ConfirmSheet` and the prompt in `WeeklyFoodsSection`

**Files:**
- Create: `components/ui/ConfirmSheet.tsx`
- Modify: `components/FoodGroupRow.tsx` (optional `onGroupToggle`)
- Modify: `components/WeeklyFoodsSection.tsx`

**Interfaces:**
- Consumes: `weeklyFoodCheckAction`, `weeklyGroupCheckKeys` (Task 8).
- Produces: `default ConfirmSheet(props: { message: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void })`, rendered only while open. `FoodGroupRow` prop `onGroupToggle?: () => void`. `WeeklyFoodsSection` props unchanged.

- [ ] **Step 1: Create `components/ui/ConfirmSheet.tsx`**

```tsx
"use client"

import { useEffect, useId, useRef } from "react"
import { createPortal } from "react-dom"

interface ConfirmSheetProps {
  message: string
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
}

// Bottom-sheet confirmation, same look as the History delete sheet
// (app/history/page.tsx). Portaled to body at z-80 so it sits above
// DayEditor's full-screen layer (z-70).
export default function ConfirmSheet({ message, confirmLabel, onConfirm, onCancel }: ConfirmSheetProps) {
  const labelId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    return () => returnTo?.focus()
  }, [])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault()
      onCancel()
    } else if (e.key === "Tab") {
      // Two buttons only: keep focus inside the sheet.
      e.preventDefault()
      const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current
      next?.focus()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={e => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={labelId}
        onKeyDown={onKeyDown}
        className="bg-white w-full rounded-t-2xl px-6 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)" }}
      >
        <p id={labelId} className="text-base font-semibold mb-5" style={{ color: "var(--color-text-primary)" }}>
          {message}
        </p>
        <div className="flex gap-3">
          <button
            ref={confirmRef}
            type="button"
            className="flex-1 min-h-[44px] py-3 rounded-xl text-sm font-semibold"
            style={{ background: "var(--color-primary-mid)", color: "#fff" }}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="flex-1 min-h-[44px] py-3 rounded-xl text-sm font-semibold"
            style={{ background: "var(--color-primary-border)", color: "var(--color-text-primary)" }}
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
```

- [ ] **Step 2: `FoodGroupRow` optional group handler**

Add to the props interface:

```ts
  /** Replaces the default all-or-nothing group toggle (weekly groups, spec rule 10). */
  onGroupToggle?: () => void
```

Add `onGroupToggle` to the destructured params. At the top of `handleGroupCheck`, add `if (onGroupToggle) return onGroupToggle()`.

- [ ] **Step 3: Apply the prompt in `WeeklyFoodsSection`**

1. Imports: change the `@/lib/schedule` import to `import { WeeklyFoodStatus, formatGivenTag, weeklyFoodCheckAction, weeklyGroupCheckKeys } from "@/lib/schedule"`. Add `import ConfirmSheet from "./ui/ConfirmSheet"`.
2. After `const [expanded, setExpanded] = useState(false)`, add `const [pending, setPending] = useState<{ key: string; message: string } | null>(null)` (before the `weeklyFoods.length === 0` early return).
3. After `givenElsewhere`, add:

```ts
  // Spec rule 5: a repeat give this week asks first. Cancel writes nothing.
  function checkFood(key: string, val: boolean) {
    const name = key.slice("morning-weekly-".length)
    const action = weeklyFoodCheckAction(name, val, s, targetDate)
    if (action.kind === "confirm") setPending({ key, message: action.message })
    else onCheck(key, val)
  }
```

4. On `<FoodGroupRow ...>`: change `onCheck={onCheck}` to `onCheck={checkFood}` and add:

```tsx
                  onGroupToggle={() => {
                    const { keys, value } = weeklyGroupCheckKeys(names, checkedFoods, s, targetDate)
                    keys.forEach(k => onCheck(k, value))
                  }}
```

5. On the standalone `<FoodItem ...>`: change `onChange={val => onCheck(key, val)}` to `onChange={val => checkFood(key, val)}`.
6. Just before the outer closing `</div>`, add:

```tsx
      {pending && (
        <ConfirmSheet
          message={pending.message}
          confirmLabel="Record"
          onConfirm={() => { onCheck(pending.key, true); setPending(null) }}
          onCancel={() => setPending(null)}
        />
      )}
```

- [ ] **Step 4: Typecheck, test, build**

Run: `npx tsc --noEmit && npx vitest run && npm run build`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add components/ui/ConfirmSheet.tsx components/FoodGroupRow.tsx components/WeeklyFoodsSection.tsx
git commit -m "feat(weekly): confirm before recording a repeat weekly give

Claude-Session: https://claude.ai/code/session_01PLuyDVXXyUeSewp2QTt1QN"
```

---

### Task 10: Verification for the amendment

- [ ] Rerun Task 7 Steps 1 and 2.
- [ ] Add QA scenario tests for items 17 to 20 to `lib/weeklyFoods.qa.test.ts` (prompt rule through the Today and DayEditor overlays).
- [ ] Reviewer gate on Tasks 8 and 9, then QA items 17 to 21 (on-device items go to Project Owner UI sign-off).
- [ ] Update BRIEF.md Current Status and commit.

---

## Slice 1: per-food weekly targets (Tasks 11 to 17, written 2026-11-19, not built)

Task-level contract. On Project Owner go, the Architect writes full step code (tests first) under each task before Dev starts.

### Task 11: Cadence model and header parsing
- Modify `lib/types.ts`: `WeeklyCadence` (min per week count, max per week count, cycle days list, ad hoc); optional `cadence`, `cadenceText`, `cadenceNeedsReview` on `WeeklyFood`.
- Create `lib/cadence.ts`: `parseCadenceText(text)` returns `{ cadence, needsReview }`; `weeklyTarget(food)` returns a number or null; `applyCadence(schedule)` sets the fields on every weekly food.
- Test `lib/cadence.test.ts`: every header in spec Testing item 2.

### Task 12: Target-aware weekly status
- `lib/schedule.ts`: `getWeeklyFoodCadence(windowRows, food, targetDate, targetDay)`; `getWeeklyFoodStatus(windowRows, weeklyFoods, targetDate, targetDay)` gains `perFood` and target-based counts; name-based lookup (decision 8).
- Callers: `components/DailyView.tsx` (target day `treatmentAnchor.day` for Today, row `day` for past), `components/DayEditor.tsx` (`entry.day`), `lib/weeklyFoods.qa.test.ts`.
- Tests: spec Testing item 3; existing weekly-status tests updated to the new signature.

### Task 13: Target-aware prompt rules
- `weeklyFoodCheckAction`: confirm only when the count on other days is at least target; never for ad hoc.
- `weeklyGroupCheckKeys` returns either write (keys, value) or confirm (keys, message) per spec rule 12.
- Tests: spec Testing item 4.

### Task 14: UI for targets
- `components/WeeklyFoodsSection.tsx`: header "N of M done" or "No weekly targets"; per-row counter for targets above 1; tint at target; behind marker on Today only; pending confirmation holds a list of keys.
- `components/FoodItem.tsx` and `components/FoodGroupRow.tsx`: optional counter and behind-marker text props.
- Grayscale check of the marker and tint before handing to QA.

### Task 15: Parser, Edit Foods, review screens
- `app/api/parse-schedule/route.ts`: prompt asks for `cadenceText`; non-daily, non-treatment, non-range, non-med sections go to `weeklyFoods`; medication examples no longer name drugs; `applyCadence` runs before the response.
- `app/edit-foods/page.tsx`: "Times per week" field per weekly food; review flag with the header and "Looks right".
- `components/ScheduleReview.tsx`, `components/NewCycleReview.tsx`: read-only cadence text and flag.

### Task 16: Ramp gate and hard rules
- `lib/schedule.ts`: `countsTowardRampDay`; `app/daily/page.tsx:240` uses it.
- Tests: spec Testing items 5 and 6, added to the "advancement and buffer key only on treatment foods" block.

### Task 17: Verification
- `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- QA scenario tests for spec QA items 1 to 4 in `lib/weeklyFoods.qa.test.ts`.
- Parse the confirmed 11/16 notes through the local route (no database writes) and report the five checks.
- Reviewer gate, then QA. On-device items to Project Owner UI sign-off.
- Update BRIEF.md Current Status and commit.
