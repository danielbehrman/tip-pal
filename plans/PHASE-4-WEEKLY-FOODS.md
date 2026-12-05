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
9. **Slack and the behind marker.** Slack = days still available (7 minus the viewed day's treatment day, plus 1 if not yet given that day) minus gives still needed. The marker shows on the Today tab only. Approved by Project Owner 2026-11-19.
10. **Ad hoc group members.** A member with no target counts as below target, so a group tap records it silently. Approved by Project Owner 2026-11-19, with a test.
11. **Ramp gate (L3).** `countsTowardRampDay(checkedFoods)` in `lib/schedule.ts`, true when any checked key does not start with `morning-weekly-`. Used at `app/daily/page.tsx:240`.
12. **Cadence is a standalone type (Project Owner, 2026-11-19).** `Cadence` is exported from `lib/types.ts` on its own, and `WeeklyFood.cadence` references it. No cadence behavior is added to treatment or daily foods in this slice. A 3x food may become a treatment food later, and the type must be reusable then. Medication keys are excluded from the name lookup (approved 2026-11-19).
13. **Groups and targets.** A weekly group card is tinted when it has at least one member with a target and every member with a target has met it. On the Today tab the group card shows one behind marker that names each behind member, for example "Behind: Flax 2 more needed, 1 day left". The group card shows no counter; the members' own rows inside the expanded group stay as they are. Flagged for Project Owner UI sign-off.
14. **Behind marker look.** A small dark pill (`--color-text-primary` background, white text) with a warning-triangle icon and the text label. It is the only dark-filled element on a weekly row, so it reads by brightness in grayscale. Flagged for Project Owner UI sign-off.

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

## Slice 1: per-food weekly targets (Tasks 11 to 17)

Written 2026-11-19 after Project Owner go. Spec: `docs/superpowers/specs/2026-10-13-weekly-foods-tracker-design.md` (2026-11-19 revision). Criteria: BRIEF.md ticket "Weekly Maintenance Foods tracker", 1 to 22.

Global constraints for Tasks 11 to 17:
1. No migration. Cadence lives in `schedules.parsed_data`.
2. Weekly-section foods and medications never move or block position and never change buffer.
3. No cadence behavior on treatment or daily foods (decision 12).
4. No pop-ups other than the existing repeat-give confirmation.
5. Never color alone: every state also has a text label.
6. Tests live in `lib/` (no vitest alias for `@/`). Run with `npx vitest run`.

---

### Task 11: Cadence model and header parsing

**Files:**
- Modify: `lib/types.ts` (`WeeklyFood`, new `Cadence`)
- Create: `lib/cadence.ts`
- Test: `lib/cadence.test.ts`

**Interfaces produced:**
- `type Cadence = { kind: "minPerWeek"; count: number } | { kind: "maxPerWeek"; count: number } | { kind: "cycleDays"; days: number[] } | { kind: "adHoc" }`
- `parseCadenceText(text: string | null | undefined): { cadence: Cadence; needsReview: boolean }`
- `weeklyTarget(food: WeeklyFood): number | null`
- `applyCadence(schedule: ParsedSchedule): ParsedSchedule`
- `setWeeklyTarget(food: WeeklyFood, target: number | null): WeeklyFood`
- `confirmCadence(food: WeeklyFood): WeeklyFood`
- `cadenceLabel(food: WeeklyFood): string`
- `cadenceReviewText(food: WeeklyFood): string | null`

- [ ] **Step 1: Write the failing tests** in `lib/cadence.test.ts`:

```ts
import { describe, it, expect } from "vitest"
import { parseCadenceText, weeklyTarget, applyCadence, setWeeklyTarget, confirmCadence, cadenceLabel, cadenceReviewText } from "./cadence"
import { ParsedSchedule, WeeklyFood } from "./types"

const food = (extra: Partial<WeeklyFood> = {}): WeeklyFood => ({ name: "Chia", dose: 0.25, unit: "tsp", prepNote: null, ...extra })

describe("parseCadenceText", () => {
  const min = (count: number) => ({ cadence: { kind: "minPerWeek", count }, needsReview: false })
  const review = { cadence: { kind: "adHoc" }, needsReview: true }
  it.each([
    ["Weekly", min(1)],
    ["Once a week", min(1)],
    ["1x / week", min(1)],
    ["3 / Week", min(3)],
    ["3/week", min(3)],
    ["3x/week", min(3)],
    ["3 times a week", min(3)],
    ["2 per week", min(2)],
    ["Weekly Maintenance Foods:", min(1)],
    ["Up to 2 / week", { cadence: { kind: "maxPerWeek", count: 2 }, needsReview: false }],
    ["Days 1, 4", { cadence: { kind: "cycleDays", days: [1, 4] }, needsReview: false }],
    ["Every other day", review],
    ["3-5x/week", review],
    ["", review],
    ["8 / week", review],
  ])("%s", (text, expected) => {
    expect(parseCadenceText(text)).toEqual(expected)
  })
  it("treats a missing header as ad hoc, flagged", () => {
    expect(parseCadenceText(undefined)).toEqual(review)
  })
})

describe("weeklyTarget", () => {
  it("is 1 when cadence is missing (schedules saved before Slice 1)", () => {
    expect(weeklyTarget(food())).toBe(1)
  })
  it("is the min-per-week count", () => {
    expect(weeklyTarget(food({ cadence: { kind: "minPerWeek", count: 3 } }))).toBe(3)
  })
  it("is null for max, cycle-day and ad hoc cadences", () => {
    expect(weeklyTarget(food({ cadence: { kind: "maxPerWeek", count: 2 } }))).toBeNull()
    expect(weeklyTarget(food({ cadence: { kind: "cycleDays", days: [1, 4] } }))).toBeNull()
    expect(weeklyTarget(food({ cadence: { kind: "adHoc" } }))).toBeNull()
  })
})

describe("applyCadence", () => {
  const schedule = (weeklyFoods: WeeklyFood[]): ParsedSchedule => ({ maintenanceFoods: [], weeklyFoods, treatmentFoods: [], recommendedFoods: [], medications: [] })
  it("sets cadence from cadenceText and flags only unrecognized headers", () => {
    const out = applyCadence(schedule([
      food({ name: "Pumpkin Seed", cadenceText: "3 / Week" }),
      food({ name: "Pine Nut", cadenceText: "Weekly" }),
      food({ name: "Odd", cadenceText: "Every other day" }),
    ]))
    expect(out.weeklyFoods[0]).toEqual(expect.objectContaining({ cadence: { kind: "minPerWeek", count: 3 }, cadenceText: "3 / Week" }))
    expect(out.weeklyFoods[0].cadenceNeedsReview).toBeUndefined()
    expect(out.weeklyFoods[1].cadence).toEqual({ kind: "minPerWeek", count: 1 })
    expect(out.weeklyFoods[2]).toEqual(expect.objectContaining({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
  })
  it("keeps a food with no header as ad hoc and flagged, never dropped", () => {
    const out = applyCadence(schedule([food()]))
    expect(out.weeklyFoods).toHaveLength(1)
    expect(out.weeklyFoods[0]).toEqual(expect.objectContaining({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
  })
  it("ignores a non-string cadenceText from the model", () => {
    const out = applyCadence(schedule([food({ cadenceText: 3 as unknown as string })]))
    expect(out.weeklyFoods[0].cadenceText).toBeUndefined()
    expect(out.weeklyFoods[0].cadenceNeedsReview).toBe(true)
  })
  it("leaves every other section untouched", () => {
    const s = { ...schedule([]), maintenanceFoods: [{ name: "Milk", dose: 1, unit: "ml", capped: true, prepNote: null }] }
    expect(applyCadence(s).maintenanceFoods).toBe(s.maintenanceFoods)
  })
})

describe("Edit Foods helpers", () => {
  it("setWeeklyTarget sets min per week and clears the flag", () => {
    const out = setWeeklyTarget(food({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }), 3)
    expect(out.cadence).toEqual({ kind: "minPerWeek", count: 3 })
    expect(out.cadenceNeedsReview).toBeUndefined()
  })
  it("setWeeklyTarget with null makes the food ad hoc", () => {
    expect(setWeeklyTarget(food(), null).cadence).toEqual({ kind: "adHoc" })
  })
  it("confirmCadence clears the flag and keeps the cadence", () => {
    const out = confirmCadence(food({ cadence: { kind: "adHoc" }, cadenceNeedsReview: true }))
    expect(out.cadence).toEqual({ kind: "adHoc" })
    expect(out.cadenceNeedsReview).toBeUndefined()
  })
})

describe("cadence labels", () => {
  it("names each cadence", () => {
    expect(cadenceLabel(food())).toBe("1 / week")
    expect(cadenceLabel(food({ cadence: { kind: "minPerWeek", count: 3 } }))).toBe("3 / week")
    expect(cadenceLabel(food({ cadence: { kind: "maxPerWeek", count: 2 } }))).toBe("Up to 2 / week")
    expect(cadenceLabel(food({ cadence: { kind: "cycleDays", days: [1, 4] } }))).toBe("Days 1, 4")
    expect(cadenceLabel(food({ cadence: { kind: "adHoc" } }))).toBe("No weekly target")
  })
  it("review text quotes the header, or says there was none", () => {
    expect(cadenceReviewText(food())).toBeNull()
    expect(cadenceReviewText(food({ cadenceNeedsReview: true, cadenceText: "Every other day" })))
      .toBe("Check this food: the notes said 'Every other day'")
    expect(cadenceReviewText(food({ cadenceNeedsReview: true })))
      .toBe("Check this food: the notes gave no times per week")
  })
})
```

- [ ] **Step 2: Run to verify it fails.** `npx vitest run lib/cadence.test.ts`. Expected: FAIL, cannot resolve `./cadence`.

- [ ] **Step 3: Add the type** to `lib/types.ts`, replacing `WeeklyFood`:

```ts
/**
 * How often a food is due per cycle week. Standalone so treatment or daily
 * foods can reuse it later; in Slice 1 only WeeklyFood carries it.
 */
export type Cadence =
  | { kind: "minPerWeek"; count: number }
  | { kind: "maxPerWeek"; count: number }
  | { kind: "cycleDays"; days: number[] }
  | { kind: "adHoc" }

export interface WeeklyFood {
  name: string
  dose: number
  unit: string
  prepNote: string | null
  /** Missing means min per week 1, so schedules saved before Slice 1 keep working. */
  cadence?: Cadence
  /** The plan-of-care section header as written, e.g. "3 / Week". */
  cadenceText?: string
  /** The header was not recognized. Edit Foods asks the family to check it. */
  cadenceNeedsReview?: boolean
}
```

- [ ] **Step 4: Create `lib/cadence.ts`:**

```ts
import { Cadence, ParsedSchedule, WeeklyFood } from "./types"

// Spec rule 13: app code, not the model, turns a section header into a cadence.
const PER_WEEK = String.raw`\s*(?:x|times)?\s*(?:\/|per|a)\s*week`

export function parseCadenceText(text: string | null | undefined): { cadence: Cadence; needsReview: boolean } {
  const t = (text ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/:$/, "")
    .replace(/( maintenance)?( foods?)?$/, "")
    .trim()
  const inWeek = (n: number) => Number.isInteger(n) && n >= 1 && n <= 7
  const flagged = { cadence: { kind: "adHoc" } as Cadence, needsReview: true }

  if (t === "weekly" || /^once (a|per) week$/.test(t)) {
    return { cadence: { kind: "minPerWeek", count: 1 }, needsReview: false }
  }
  const upTo = t.match(new RegExp(`^up to (\\d+)${PER_WEEK}$`))
  if (upTo) {
    const n = Number(upTo[1])
    return inWeek(n) ? { cadence: { kind: "maxPerWeek", count: n }, needsReview: false } : flagged
  }
  const days = t.match(/^days? (\d+(?:\s*(?:,|and|&)\s*\d+)*)$/)
  if (days) {
    const list = days[1].split(/\s*(?:,|and|&)\s*/).map(Number)
    return list.every(inWeek)
      ? { cadence: { kind: "cycleDays", days: [...new Set(list)].sort((a, b) => a - b) }, needsReview: false }
      : flagged
  }
  const perWeek = t.match(new RegExp(`^(\\d+)${PER_WEEK}$`))
  if (perWeek && inWeek(Number(perWeek[1]))) {
    return { cadence: { kind: "minPerWeek", count: Number(perWeek[1]) }, needsReview: false }
  }
  return flagged
}

/** Gives per cycle week the food should get, or null when it has no target (ad hoc). */
export function weeklyTarget(food: WeeklyFood): number | null {
  const cadence = food.cadence ?? { kind: "minPerWeek", count: 1 }
  return cadence.kind === "minPerWeek" ? cadence.count : null
}

/** Runs after the model parse: sets cadence and the review flag on every weekly food. */
export function applyCadence(schedule: ParsedSchedule): ParsedSchedule {
  return {
    ...schedule,
    weeklyFoods: schedule.weeklyFoods.map(food => {
      const text = typeof food.cadenceText === "string" ? food.cadenceText.trim() : ""
      const { cadence, needsReview } = parseCadenceText(text)
      return { ...food, cadence, cadenceText: text || undefined, cadenceNeedsReview: needsReview || undefined }
    }),
  }
}

/** Edit Foods "Times per week": a number sets a target, blank (null) makes it ad hoc. Clears the flag. */
export function setWeeklyTarget(food: WeeklyFood, target: number | null): WeeklyFood {
  const cadence: Cadence = target === null ? { kind: "adHoc" } : { kind: "minPerWeek", count: target }
  return { ...food, cadence, cadenceNeedsReview: undefined }
}

/** Edit Foods "Looks right": keep the cadence, clear the flag. */
export function confirmCadence(food: WeeklyFood): WeeklyFood {
  return { ...food, cadenceNeedsReview: undefined }
}

/** Read-only cadence text for the parse review screens. */
export function cadenceLabel(food: WeeklyFood): string {
  const cadence = food.cadence ?? { kind: "minPerWeek", count: 1 }
  switch (cadence.kind) {
    case "minPerWeek": return `${cadence.count} / week`
    case "maxPerWeek": return `Up to ${cadence.count} / week`
    case "cycleDays": return `Days ${cadence.days.join(", ")}`
    case "adHoc": return "No weekly target"
  }
}

export function cadenceReviewText(food: WeeklyFood): string | null {
  if (!food.cadenceNeedsReview) return null
  return food.cadenceText
    ? `Check this food: the notes said '${food.cadenceText}'`
    : "Check this food: the notes gave no times per week"
}
```

- [ ] **Step 5: Run to verify it passes.** `npx vitest run lib/cadence.test.ts`. Expected: PASS. Then `npx tsc --noEmit`: clean.

- [ ] **Step 6: Commit.** `git add lib/types.ts lib/cadence.ts lib/cadence.test.ts && git commit -m "feat(cadence): Cadence type and section-header parsing for weekly foods"`

---

### Task 12: Target-aware weekly status

**Files:**
- Modify: `lib/schedule.ts` (`WeeklyFoodStatus`, `getWeeklyFoodStatus`, new `WeeklyFoodCadence`, `getWeeklyFoodCadence`, `weeklyBehindLabel`)
- Modify: `components/DailyView.tsx:189-190`, `components/DayEditor.tsx:123-124`
- Test: `lib/schedule.test.ts` (new block "getWeeklyFoodCadence")

**Interfaces:**
- Consumes: `weeklyTarget` (Task 11).
- Produces:
  - `interface WeeklyFoodCadence { count: number; target: number | null; met: boolean; slack: number | null }`
  - `getWeeklyFoodCadence(windowRows: DoseLogDay[], food: WeeklyFood, targetDate: string | null, targetDay: number | null): WeeklyFoodCadence`
  - `getWeeklyFoodStatus(windowRows, weeklyFoods, targetDate: string | null = null, targetDay: number | null = null): WeeklyFoodStatus`, where `WeeklyFoodStatus` gains `perFood: Map<string, WeeklyFoodCadence>`; `givenCount` = foods at target; `total` = foods with a target.
  - `weeklyBehindLabel(c: WeeklyFoodCadence): string | null`

- [ ] **Step 1: Write the failing tests**, appended after the `describe("getWeeklyFoodStatus")` block in `lib/schedule.test.ts` (add `getWeeklyFoodCadence, weeklyBehindLabel` to the import):

```ts
describe("getWeeklyFoodCadence", () => {
  const three: WeeklyFood = { name: "Chia", dose: 0.25, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } }
  const one: WeeklyFood = { name: "Chia", dose: 0.25, unit: "tsp", prepNote: null }
  const adHoc: WeeklyFood = { ...one, cadence: { kind: "adHoc" } }
  const given = (date: string, key = "morning-weekly-Chia") => wkRow(date, 1, { [key]: true })

  it("target 1: met after one give", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], one, "2026-09-03", 3)).toEqual({ count: 1, target: 1, met: true, slack: 5 })
  })
  it("target 3: two gives is not met", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01"), given("2026-09-02")], three, "2026-09-03", 3)
    expect([c.count, c.target, c.met]).toEqual([2, 3, false])
  })
  it("counts a give from each food key prefix, by name, any case", () => {
    const rows = [given("2026-09-01"), given("2026-09-02", "morning-Chia"), given("2026-09-03", "evening-chia")]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-04", 4).count).toBe(3)
  })
  it("ignores medication keys", () => {
    const rows = [given("2026-09-01", "morning-med-Chia"), given("2026-09-02", "evening-med-Chia")]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-03", 3).count).toBe(0)
  })
  it("counts a day once when it has several keys for the food", () => {
    const rows = [wkRow("2026-09-01", 1, { "morning-weekly-Chia": true, "morning-Chia": true })]
    expect(getWeeklyFoodCadence(rows, three, "2026-09-02", 2).count).toBe(1)
  })
  it("ignores false keys", () => {
    expect(getWeeklyFoodCadence([wkRow("2026-09-01", 1, { "morning-weekly-Chia": false })], three, "2026-09-02", 2).count).toBe(0)
  })
  it("slack on day 1 with nothing given is 7 days minus 3 needed", () => {
    expect(getWeeklyFoodCadence([], three, "2026-09-01", 1).slack).toBe(4)
  })
  it("slack on day 5: 3 days left (5, 6, 7) for 3 gives is 0, not behind", () => {
    expect(getWeeklyFoodCadence([], three, "2026-09-05", 5).slack).toBe(0)
  })
  it("slack on day 5 after today's give: 2 days left for 2 gives is 0", () => {
    expect(getWeeklyFoodCadence([given("2026-09-05")], three, "2026-09-05", 5).slack).toBe(0)
  })
  it("slack on day 6 with one give is 0, not behind: 2 days left, 2 needed", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], three, "2026-09-06", 6).slack).toBe(0)
  })
  it("slack on day 7 with one give is behind", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01")], three, "2026-09-07", 7)
    expect(c.slack).toBe(-1)
    expect(weeklyBehindLabel(c)).toBe("Behind: 2 more needed, 1 day left")
  })
  it("slack on day 7 after today's give, still short", () => {
    const c = getWeeklyFoodCadence([given("2026-09-01"), given("2026-09-07")], three, "2026-09-07", 7)
    expect(c.slack).toBe(-1)
    expect(weeklyBehindLabel(c)).toBe("Behind: 1 more needed, 0 days left")
  })
  it("no behind label at or above zero slack", () => {
    expect(weeklyBehindLabel(getWeeklyFoodCadence([], three, "2026-09-05", 5))).toBeNull()
  })
  it("ad hoc: count only, no target, never met, no slack", () => {
    expect(getWeeklyFoodCadence([given("2026-09-01")], adHoc, "2026-09-07", 7)).toEqual({ count: 1, target: null, met: false, slack: null })
    expect(weeklyBehindLabel(getWeeklyFoodCadence([], adHoc, "2026-09-07", 7))).toBeNull()
  })
  it("slack is null without a target day", () => {
    expect(getWeeklyFoodCadence([], three, null, null).slack).toBeNull()
  })
})

describe("getWeeklyFoodStatus with targets", () => {
  const foods: WeeklyFood[] = [
    { name: "Chia", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } },
    { name: "Pine Nut", dose: 20, unit: "nuts", prepNote: null },
    { name: "Odd", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "adHoc" } },
  ]
  it("counts foods at target out of foods with a target", () => {
    const rows = [
      wkRow("2026-09-01", 1, { "morning-weekly-Chia": true, "morning-weekly-Pine Nut": true, "morning-weekly-Odd": true }),
      wkRow("2026-09-02", 1, { "morning-weekly-Chia": true }),
    ]
    const s = getWeeklyFoodStatus(rows, foods, "2026-09-03", 3)
    expect([s.givenCount, s.total, s.allGiven]).toEqual([1, 2, false])
    expect(s.perFood.get("Chia")).toEqual({ count: 2, target: 3, met: false, slack: 4 })
    expect(s.perFood.get("Odd")?.target).toBeNull()
    expect(s.givenDates.get("Chia")).toEqual(["2026-09-01", "2026-09-02"])
  })
  it("is all given once every food with a target is met", () => {
    const rows = ["01", "02", "03"].map(d => wkRow(`2026-09-${d}`, 1, { "morning-weekly-Chia": true, "morning-weekly-Pine Nut": true }))
    expect(getWeeklyFoodStatus(rows, foods, "2026-09-03", 3).allGiven).toBe(true)
  })
  it("is never all given when no food has a target", () => {
    const s = getWeeklyFoodStatus([wkRow("2026-09-01", 1, { "morning-weekly-Odd": true })], [foods[2]], "2026-09-01", 1)
    expect([s.total, s.allGiven]).toEqual([0, false])
  })
})
```

- [ ] **Step 2: Run to verify it fails.** `npx vitest run lib/schedule.test.ts`. Expected: FAIL, `getWeeklyFoodCadence` is not exported.

- [ ] **Step 3: Implement** in `lib/schedule.ts`. Add `import { weeklyTarget } from "./cadence"` at the top and `WeeklyFood` stays imported. Replace the `WeeklyFoodStatus` interface and `getWeeklyFoodStatus` with:

```ts
export interface WeeklyFoodCadence {
  /** Days in the week window with a give. */
  count: number
  /** Min gives per week, or null for a food with no target (ad hoc). */
  target: number | null
  met: boolean
  /** Days still available minus gives still needed. Null without a target or target day. */
  slack: number | null
}

export interface WeeklyFoodStatus {
  /** Weekly food name → ascending dose_dates in the window with a give. */
  givenDates: Map<string, string[]>
  perFood: Map<string, WeeklyFoodCadence>
  /** Foods that have met their target. */
  givenCount: number
  /** Foods that have a target. */
  total: number
  /** Every food with a target has met it. False when no food has one. */
  allGiven: boolean
}

// Decision 8: a give is any food key for this name, whatever its prefix.
// Medication keys never count (stripFoodKeyPrefix drops them). A day counts once.
function foodGiveDates(windowRows: DoseLogDay[], name: string): string[] {
  const want = name.trim().toLowerCase()
  const dates = new Set<string>()
  for (const row of windowRows) {
    const given = Object.entries(row.checkedFoods).some(
      ([key, val]) => val && stripFoodKeyPrefix(key)?.trim().toLowerCase() === want
    )
    if (given) dates.add(row.doseDate)
  }
  return [...dates].sort()
}

function cadenceFromDates(dates: string[], food: WeeklyFood, targetDate: string | null, targetDay: number | null): WeeklyFoodCadence {
  const count = dates.length
  const target = weeklyTarget(food)
  const met = target !== null && count >= target
  let slack: number | null = null
  if (target !== null && targetDay !== null) {
    const needed = Math.max(0, target - count)
    const givenOnTarget = targetDate !== null && dates.includes(targetDate)
    const available = 7 - targetDay + (givenOnTarget ? 0 : 1)
    slack = available - needed
  }
  return { count, target, met, slack }
}

/** Spec rules 3 and 6 for one food over the week window. */
export function getWeeklyFoodCadence(
  windowRows: DoseLogDay[],
  food: WeeklyFood,
  targetDate: string | null,
  targetDay: number | null
): WeeklyFoodCadence {
  return cadenceFromDates(foodGiveDates(windowRows, food.name), food, targetDate, targetDay)
}

/** "Behind: 2 more needed, 1 day left" when slack is below 0, else null. */
export function weeklyBehindLabel(c: WeeklyFoodCadence): string | null {
  if (c.target === null || c.slack === null || c.slack >= 0) return null
  const needed = Math.max(0, c.target - c.count)
  const daysLeft = c.slack + needed
  return `Behind: ${needed} more needed, ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`
}

export function getWeeklyFoodStatus(
  windowRows: DoseLogDay[],
  weeklyFoods: WeeklyFood[],
  targetDate: string | null = null,
  targetDay: number | null = null
): WeeklyFoodStatus {
  const givenDates = new Map<string, string[]>()
  const perFood = new Map<string, WeeklyFoodCadence>()
  for (const food of weeklyFoods) {
    const dates = foodGiveDates(windowRows, food.name)
    givenDates.set(food.name, dates)
    perFood.set(food.name, cadenceFromDates(dates, food, targetDate, targetDay))
  }
  const targeted = [...perFood.values()].filter(c => c.target !== null)
  const givenCount = targeted.filter(c => c.met).length
  return {
    givenDates,
    perFood,
    givenCount,
    total: targeted.length,
    allGiven: targeted.length > 0 && givenCount === targeted.length,
  }
}
```

- [ ] **Step 4: Callers.** `components/DailyView.tsx:189-190` becomes:

```ts
        const weekWindow = getWeekWindow(rows, view.date, targetWeek, cycleStartDate)
        const targetDay = view.kind === "today" ? treatmentAnchor.day : (pastEntry?.day ?? null)
        weeklyStatus = { kind: "ok", status: getWeeklyFoodStatus(weekWindow, schedule.weeklyFoods, view.date, targetDay) }
```

`components/DayEditor.tsx:124` becomes:

```ts
    weeklyStatus = { kind: "ok", status: getWeeklyFoodStatus(weekWindow, fallbackSchedule.weeklyFoods, entry.doseDate, entry.day) }
```

`lib/weeklyFoods.qa.test.ts` helpers pass the target date and a day: `todayStatus` gains a `day = 1` parameter and calls `getWeeklyFoodStatus(getWeekWindow(rows, today, anchorWeek, CYCLE), weeklyFoods, today, day)`; `editorStatus` calls `getWeeklyFoodStatus(..., weeklyFoods, entry.doseDate, entry.day)`.

- [ ] **Step 5: Run.** `npx vitest run` and `npx tsc --noEmit`. Expected: all PASS, clean. The existing weekly-status tests keep passing because a food with no cadence has target 1.

- [ ] **Step 6: Commit.** `git commit -am "feat(weekly): per-food count, target, met and slack with name-based give lookup"` (include the new test lines).

---

### Task 13: Target-aware prompt rules

**Files:**
- Modify: `lib/schedule.ts` (`weeklyFoodCheckAction`, `weeklyGroupCheckKeys`, new `WeeklyGroupAction`)
- Modify: `components/WeeklyFoodsSection.tsx` (group call site only, so the build stays green; the rest is Task 14)
- Test: `lib/schedule.test.ts` block "repeat-give prompt", `lib/weeklyFoods.qa.test.ts` QA 20

**Interfaces:**
- Consumes: `WeeklyFoodStatus.perFood` (Task 12).
- Produces: `type WeeklyGroupAction = { kind: "write"; keys: string[]; value: boolean } | { kind: "confirm"; keys: string[]; message: string }`; `weeklyGroupCheckKeys(...)` returns it.

- [ ] **Step 1: Update the tests.** In `lib/schedule.test.ts` "repeat-give prompt", every `weeklyGroupCheckKeys(...)` expectation gains `kind: "write"`, for example `.toEqual({ kind: "write", keys: ["morning-weekly-Flax"], value: true })`. Replace the test "group with every member given elsewhere and none today does nothing" with the confirmation test, and add the target cases:

```ts
  it("group with every member at target elsewhere and none today confirms with the weekday union", () => {
    expect(weeklyGroupCheckKeys(["Sesame", "Flax"], {}, status({ Sesame: ["2026-09-08", "2026-09-06"], Flax: ["2026-09-08"] }), "2026-09-09"))
      .toEqual({ kind: "confirm", keys: ["morning-weekly-Sesame", "morning-weekly-Flax"], message: "Already given Sun, Tue. Record another?" })
  })

  describe("with targets", () => {
    const foods: WeeklyFood[] = [
      { name: "Chia", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek", count: 3 } },
      { name: "Pine Nut", dose: 20, unit: "nuts", prepNote: null },
      { name: "Odd", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "adHoc" } },
    ]
    const st = (given: Record<string, string[]>) =>
      getWeeklyFoodStatus(
        Object.entries(given).flatMap(([name, ds]) => ds.map(d => wkRow(d, 1, { [`morning-weekly-${name}`]: true }))),
        foods
      )
    it("target 3: second and third gives write silently", () => {
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06"] }), "2026-09-09")).toEqual({ kind: "write" })
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06", "2026-09-07"] }), "2026-09-09")).toEqual({ kind: "write" })
    })
    it("target 3: the fourth give confirms", () => {
      expect(weeklyFoodCheckAction("Chia", true, st({ Chia: ["2026-09-06", "2026-09-07", "2026-09-08"] }), "2026-09-09"))
        .toEqual({ kind: "confirm", message: "Already given Sun, Mon, Tue. Record another?" })
    })
    it("ad hoc never confirms", () => {
      expect(weeklyFoodCheckAction("Odd", true, st({ Odd: ["2026-09-06", "2026-09-07"] }), "2026-09-09")).toEqual({ kind: "write" })
    })
    it("group: a member below target is recorded silently", () => {
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], {}, st({ Chia: ["2026-09-06"], "Pine Nut": ["2026-09-06"] }), "2026-09-09"))
        .toEqual({ kind: "write", keys: ["morning-weekly-Chia"], value: true })
    })
    it("group: an ad hoc member counts as below target (decision 10)", () => {
      expect(weeklyGroupCheckKeys(["Odd", "Pine Nut"], {}, st({ Odd: ["2026-09-06"], "Pine Nut": ["2026-09-06"] }), "2026-09-09"))
        .toEqual({ kind: "write", keys: ["morning-weekly-Odd"], value: true })
    })
    it("group: every member at target confirms", () => {
      const s = st({ Chia: ["2026-09-06", "2026-09-07", "2026-09-08"], "Pine Nut": ["2026-09-06"] })
      expect(weeklyGroupCheckKeys(["Chia", "Pine Nut"], {}, s, "2026-09-09"))
        .toEqual({ kind: "confirm", keys: ["morning-weekly-Chia", "morning-weekly-Pine Nut"], message: "Already given Sun, Mon, Tue. Record another?" })
    })
  })
```

In `lib/weeklyFoods.qa.test.ts` QA 20, each `weeklyGroupCheckKeys` expectation gains `kind: "write"`.

- [ ] **Step 2: Run to verify they fail.** `npx vitest run`. Expected: FAIL on the new and changed cases.

- [ ] **Step 3: Implement** in `lib/schedule.ts`, replacing both functions and their doc comments:

```ts
/**
 * Spec rule 7: adding a give asks first only when the food's gives on other
 * days already reach its target. Below target, any uncheck, a food with no
 * target, and a week that failed to load (status null) write straight through.
 */
export function weeklyFoodCheckAction(
  foodName: string,
  value: boolean,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): WeeklyCheckAction {
  if (!value || !status) return { kind: "write" }
  const target = status.perFood.get(foodName)?.target ?? null
  if (target === null) return { kind: "write" }
  const others = (status.givenDates.get(foodName) ?? []).filter(d => d !== targetDate)
  if (others.length < target) return { kind: "write" }
  return { kind: "confirm", message: `Already given ${formatWeekdays(others)}. Record another?` }
}

export type WeeklyGroupAction =
  | { kind: "write"; keys: string[]; value: boolean }
  | { kind: "confirm"; keys: string[]; message: string }

/**
 * Spec rule 12: a weekly group tap records today's give for members below
 * target (no target counts as below); with none, removes today's gives;
 * otherwise every member is at target elsewhere and none is checked today,
 * so it confirms with the union of their weekdays.
 */
export function weeklyGroupCheckKeys(
  foodNames: string[],
  checkedFoods: Record<string, boolean>,
  status: WeeklyFoodStatus | null,
  targetDate: string | null
): WeeklyGroupAction {
  const key = (name: string) => `morning-weekly-${name}`
  const others = (name: string) => (status?.givenDates.get(name) ?? []).filter(d => d !== targetDate)
  const belowTarget = (name: string) => {
    const target = status?.perFood.get(name)?.target ?? null
    return !status || target === null || others(name).length < target
  }
  const toRecord = foodNames.filter(n => !checkedFoods[key(n)] && belowTarget(n))
  if (toRecord.length > 0) return { kind: "write", keys: toRecord.map(key), value: true }
  const checkedToday = foodNames.filter(n => checkedFoods[key(n)])
  if (checkedToday.length > 0) return { kind: "write", keys: checkedToday.map(key), value: false }
  if (foodNames.length === 0) return { kind: "write", keys: [], value: true }
  const days = formatWeekdays([...new Set(foodNames.flatMap(others))].sort())
  return { kind: "confirm", keys: foodNames.map(key), message: `Already given ${days}. Record another?` }
}
```

In `components/WeeklyFoodsSection.tsx`, the pending state becomes `{ keys: string[]; message: string }`, `checkFood` sets `setPending({ keys: [key], message: action.message })`, the group handler becomes:

```tsx
                  onGroupToggle={() => {
                    const action = weeklyGroupCheckKeys(names, checkedFoods, s, targetDate)
                    if (action.kind === "confirm") setPending({ keys: action.keys, message: action.message })
                    else action.keys.forEach(k => onCheck(k, action.value))
                  }}
```

and Record runs `pending.keys.forEach(k => onCheck(k, true))`.

- [ ] **Step 4: Run.** `npx vitest run`, `npx tsc --noEmit`. Expected: PASS, clean.

- [ ] **Step 5: Commit.** `git commit -am "feat(weekly): repeat-give prompt and group confirmation compare against each food's target"`

---

### Task 14: UI for targets

**Files:**
- Create: `components/ui/BehindMarker.tsx`
- Modify: `components/FoodItem.tsx`, `components/FoodGroupRow.tsx`, `components/WeeklyFoodsSection.tsx`, `components/DailyView.tsx` (one prop), `components/DayEditor.tsx` (one prop)

**Interfaces:**
- Consumes: `WeeklyFoodStatus.perFood`, `weeklyBehindLabel` (Task 12), `WeeklyGroupAction` (Task 13).
- Produces: `FoodItem` props `given?: boolean`, `counter?: string`, `behind?: string`; `FoodGroupRow` prop `behind?: string`; `WeeklyFoodsSection` prop `showBehind: boolean`.

- [ ] **Step 1: Create `components/ui/BehindMarker.tsx`:**

```tsx
// Decision 14: the only dark-filled element on a weekly row, so it reads by
// brightness in grayscale. The text label carries the meaning; the icon is decoration.
export default function BehindMarker({ text }: { text: string }) {
  return (
    <p
      className="inline-flex items-center gap-1 font-semibold"
      style={{
        fontSize: 11,
        marginTop: 4,
        padding: "2px 8px",
        borderRadius: 999,
        background: "var(--color-text-primary)",
        color: "#fff",
      }}
    >
      <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 1L11.5 11H0.5L6 1Z" fill="#fff" />
        <rect x="5.35" y="4.3" width="1.3" height="3.6" fill="var(--color-text-primary)" />
        <rect x="5.35" y="8.6" width="1.3" height="1.3" fill="var(--color-text-primary)" />
      </svg>
      {text}
    </p>
  )
}
```

- [ ] **Step 2: `components/FoodItem.tsx`.** Add to the props interface:

```ts
  /** Tint for "at target this week". Defaults to having a givenTag. */
  given?: boolean
  /** "2 of 3 this week" or "2 this week". */
  counter?: string
  /** Behind-marker text. Today tab only. */
  behind?: string
```

Destructure `given, counter, behind`; `FoodCard` gets `given={given ?? !!givenTag}`. Replace the `givenTag` paragraph with:

```tsx
          {(givenTag || counter) && (
            <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-primary-mid)", marginTop: 2 }}>
              {givenTag ? `✓ ${givenTag}` : ""}
              {givenTag && counter ? " · " : ""}
              {counter ?? ""}
            </p>
          )}
          {behind && <BehindMarker text={behind} />}
```

and `import BehindMarker from "./ui/BehindMarker"`.

- [ ] **Step 3: `components/FoodGroupRow.tsx`.** Add `behind?: string` to the props ("Behind-marker text for the group. Today tab only."), destructure it, and render `{behind && <BehindMarker text={behind} />}` right after the `givenTag` paragraph. Import `BehindMarker`.

- [ ] **Step 4: `components/WeeklyFoodsSection.tsx`.** Add the prop `showBehind: boolean` ("Behind markers show on the Today tab only, decision 9."). Import `weeklyBehindLabel`. Inside the component, after `const done = !!s?.allGiven`:

```tsx
  const perFood = (name: string) => s?.perFood.get(name)

  // Spec rule 5: target 1 keeps the old look; above 1 adds "2 of 3"; ad hoc shows the count only.
  function counterText(name: string): string | undefined {
    const c = perFood(name)
    if (!c) return undefined
    if (c.target === null) return `${c.count} this week`
    return c.target > 1 ? `${c.count} of ${c.target} this week` : undefined
  }

  function behindText(name: string): string | undefined {
    const c = perFood(name)
    return showBehind && c ? (weeklyBehindLabel(c) ?? undefined) : undefined
  }
```

The badge text becomes `{s.total === 0 ? "No weekly targets" : `${s.givenCount} of ${s.total} done`}`. In the group branch:

```tsx
              const targeted = names.filter(n => perFood(n)?.target != null)
              const behindParts = names.flatMap(n => {
                const label = behindText(n)
                return label ? [`${n} ${label.slice("Behind: ".length)}`] : []
              })
```

and `FoodGroupRow` gets `given={targeted.length > 0 && targeted.every(n => perFood(n)!.met)}` and `behind={behindParts.length > 0 ? `Behind: ${behindParts.join("; ")}` : undefined}`. The single-food `FoodItem` gets `given={!!perFood(item.food.name)?.met}`, `counter={counterText(item.food.name)}`, `behind={behindText(item.food.name)}`.

- [ ] **Step 5: Callers.** `components/DailyView.tsx`: `<WeeklyFoodsSection ... showBehind={view.kind === "today"} />`. `components/DayEditor.tsx`: `showBehind={false}`.

- [ ] **Step 6: Verify.** `npx tsc --noEmit`, `npx vitest run`, `npm run build`. Then the grayscale check: run `npm run dev`, sign in as the test family, open Today with a 3 / week food behind and a food at target, take a screenshot, convert to grayscale (`sips -s format png --matchTo '/System/Library/ColorSync/Profiles/Generic Gray Profile.icc' in.png --out gray.png`), and confirm the pill, the tint and the plain row are three distinct brightness levels. If no signed-in session is available locally, record that the grayscale check moves to Project Owner on-device QA.

- [ ] **Step 7: Commit.** `git commit -am "feat(weekly): target counters, done tint at target, behind marker on Today, N of M done header"` (plus the new file).

---

### Task 15: Parser, Edit Foods, review screens

**Files:**
- Modify: `app/api/parse-schedule/route.ts` (schema, rules, `applyCadence`)
- Modify: `app/edit-foods/page.tsx` (Times per week field, review flag)
- Modify: `components/ScheduleReview.tsx`, `components/NewCycleReview.tsx` (read-only cadence and flag)

**Interfaces:**
- Consumes: `applyCadence`, `weeklyTarget`, `setWeeklyTarget`, `confirmCadence`, `cadenceLabel`, `cadenceReviewText` (Task 11).

- [ ] **Step 1: Parser prompt.** In `SYSTEM_PROMPT`, the `weeklyFoods` schema line becomes:

```
    { "name": "string", "dose": number, "unit": "string", "prepNote": "string or null", "cadenceText": "string" }
```

The `weeklyFoods` rule becomes:

```
- weeklyFoods: maintenance foods that are NOT given every day and whose section gives a single number of times per week or specific days, for example sections headed "Weekly", "3 / Week", "2x per week", "Up to 2 / week" or "Days 1, 4". Set cadenceText to that section's header exactly as written (e.g. "Weekly", "3 / Week"). Any food from a section that is not daily, not a treatment escalation, not a frequency range and not a medication also goes here, with cadenceText set to its section header as written, or "" if there is none. Never drop such a food and never put it in maintenanceFoods.
```

The `recommendedFoods` rule becomes:

```
- recommendedFoods: foods recommended at a frequency RANGE per week (e.g. "3-5x/week", "2-3 times weekly"). Set frequencyPerWeek to that range exactly as stated (e.g. "3-5"). A single number per week (e.g. "3 / Week") is a weeklyFoods section, not a recommendedFoods range.
```

The `medications` rule becomes:

```
- medications: daily medications (for example an antihistamine or an inhaled steroid), not food, not scenario kit / emergency medications. Use each medication's name exactly as written in the notes. Set frequency to how often it's given (e.g. "once daily", "twice daily").
```

In `POST`, after the `isValidSchedule` check: `return NextResponse.json({ schedule: applyCadence(parsed) }, { headers: cors })`, with `import { applyCadence } from "@/lib/cadence"`.

- [ ] **Step 2: Edit Foods.** In `app/edit-foods/page.tsx` add:

```tsx
function TimesPerWeekField({ name, value, onChange }: { name: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={7}
      aria-label={`Times per week for ${name}`}
      placeholder="Any"
      value={value ?? ""}
      onChange={e => {
        const raw = e.target.value.trim()
        if (raw === "") return onChange(null)
        const n = Number(raw)
        if (Number.isInteger(n) && n >= 1 && n <= 7) onChange(n)
      }}
      className="text-sm bg-transparent outline-none border-none text-right w-16"
      style={{ color: "var(--color-text-secondary)" }}
    />
  )
}
```

Add `replaceWeekly(index: number, food: WeeklyFood)` (sets `weeklyFoods[index] = food`). In the Weekly foods card, after each food's dose row and before its divider:

```tsx
                <div className="flex items-center justify-between px-4 pb-3">
                  <span className="text-xs" style={{ color: "var(--color-text-secondary)" }}>Times per week</span>
                  <TimesPerWeekField name={food.name} value={weeklyTarget(food)} onChange={v => replaceWeekly(i, setWeeklyTarget(food, v))} />
                </div>
                {cadenceReviewText(food) && (
                  <div className="flex items-center justify-between gap-2 px-4 pb-3">
                    <span className="text-xs font-semibold" style={{ color: "var(--color-text-primary)" }}>⚠ {cadenceReviewText(food)}</span>
                    <button
                      type="button"
                      onClick={() => replaceWeekly(i, confirmCadence(food))}
                      className="text-xs font-semibold min-h-[44px] px-2 flex-shrink-0"
                      style={{ color: "var(--color-primary-mid)" }}
                    >
                      Looks right
                    </button>
                  </div>
                )}
```

Imports: `weeklyTarget, setWeeklyTarget, confirmCadence, cadenceReviewText` from `@/lib/cadence`.

- [ ] **Step 3: Review screens.** In `components/ScheduleReview.tsx`, wrap each weekly `FoodReviewRow` in a `<div key={i}>` and add below it:

```tsx
              <p className="text-xs text-gray-600 -mt-1 mb-2">Times per week: {cadenceLabel(food)}</p>
              {cadenceReviewText(food) && (
                <p className="text-xs font-semibold mb-2" style={{ color: "var(--color-text-primary)" }}>⚠ {cadenceReviewText(food)}. You can fix it in Edit foods after saving.</p>
              )}
```

In `components/NewCycleReview.tsx`, the weekly food's meta line becomes `{food.dose} {food.unit}{food.prepNote ? ` · ${food.prepNote}` : ""} · {cadenceLabel(food)}`, followed by the same review paragraph. Imports from `@/lib/cadence`.

- [ ] **Step 4: Verify.** `npx tsc --noEmit`, `npx vitest run`, `npm run build`.

- [ ] **Step 5: Commit.** `git commit -am "feat(parser): weekly section headers become cadence; Times per week and review flag in Edit Foods"`

---

### Task 16: Ramp gate and hard rules

**Files:**
- Modify: `lib/schedule.ts` (new `countsTowardRampDay`)
- Modify: `app/daily/page.tsx:240`
- Test: `lib/schedule.test.ts` block "advancement and buffer key only on treatment foods"

**Interfaces:** Produces `countsTowardRampDay(checkedFoods: Record<string, boolean>): boolean`.

- [ ] **Step 1: Write the failing tests**, inside the "advancement and buffer key only on treatment foods" block (add `countsTowardRampDay` to the import):

```ts
  it("the ramp day counter ignores weekly-only days; every other key still counts (L3)", () => {
    expect(countsTowardRampDay({ "morning-weekly-Sesame": true })).toBe(false)
    expect(countsTowardRampDay({ "morning-weekly-Sesame": true, "morning-weekly-Flax": false })).toBe(false)
    expect(countsTowardRampDay({ "morning-Milk": true })).toBe(true)
    expect(countsTowardRampDay({ "morning-med-Cetirizine": true })).toBe(true)
    expect(countsTowardRampDay({ "evening-Walnut": true })).toBe(true)
    expect(countsTowardRampDay({})).toBe(false)
    expect(countsTowardRampDay({ "evening-Walnut": false })).toBe(false)
  })

  it("a 3 / week food that is behind does not stop a fully given treatment day from advancing", () => {
    const three = { ...sched, weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } }] }
    const c = getWeeklyFoodCadence([], three.weeklyFoods[0], "2026-09-07", 7)
    expect(c.slack).toBeLessThan(0)
    const after = recomputeFoodProgressFromHistory(three, [day({ "evening-Walnut": true, "evening-Peanut": true })], start(), new Set())
    expect(getGlobalPosition(after)).toEqual({ week: 1, day: 2 })
  })

  it("a cadence on a weekly food changes neither position nor buffer", () => {
    const three = { ...sched, weeklyFoods: [{ name: "Sesame", dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } }] }
    const rows = [day({ ...nonTreatment, "evening-Walnut": true, "evening-Peanut": true })]
    const plain = recomputeFoodProgressFromHistory(sched, rows, start(), new Set())
    const withCadence = recomputeFoodProgressFromHistory(three, rows, start(), new Set())
    expect(getGlobalPosition(withCadence)).toEqual(getGlobalPosition(plain))
    expect(buffer(withCadence)).toEqual(buffer(plain))
  })
```

- [ ] **Step 2: Run to verify it fails.** `npx vitest run lib/schedule.test.ts`. Expected: FAIL, `countsTowardRampDay` is not exported.

- [ ] **Step 3: Implement** in `lib/schedule.ts`, next to `finalizeDayRamp`:

```ts
/**
 * Decision 11 (L3): a day counts toward the reaction-ramp day counter when
 * anything other than a weekly-section food was checked. Weekly gives alone
 * never move the ramp.
 */
export function countsTowardRampDay(checkedFoods: Record<string, boolean>): boolean {
  return Object.entries(checkedFoods).some(([key, val]) => val && !key.startsWith("morning-weekly-"))
}
```

`app/daily/page.tsx:240` becomes `if (ramp && countsTowardRampDay(entry.checkedFoods)) {`, with `countsTowardRampDay` added to its `@/lib/schedule` import. Update the comment above it: "Weekly-section gives alone do not count (decision 11)."

- [ ] **Step 4: Run.** `npx vitest run`, `npx tsc --noEmit`. Expected: PASS, clean.

- [ ] **Step 5: Commit.** `git commit -am "fix(ramp): weekly-only days do not advance the ramp day counter; hard-rule tests for targets"`

---

### Task 17: Verification

- [ ] **Step 1: QA scenario tests** appended to `lib/weeklyFoods.qa.test.ts` for spec QA items 1 to 4:

```ts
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
```

(Import `weeklyBehindLabel` in that file.)

- [ ] **Step 2: Full run.** `npx vitest run`, `npx tsc --noEmit`, `npm run build`. All must pass.

- [ ] **Step 3: Commit.** `git commit -am "test(qa): Slice 1 target scenarios"`

- [ ] **Step 4: Reviewer gate** (fresh subagent): checks the diff against criteria 1 to 22, the spec and this plan. Findings route back to Dev.

- [ ] **Step 5: QA gate** (fresh subagent): every permutation in the spec's Testing section has a passing test; reports anything only checkable on device.

- [ ] **Step 6: Real parse (Project Owner authorization 2026-11-19).** Open only `~/Documents/Family/TIP - Joshy/Visit 11 - 2026.11 TIP Notes.pdf`, read-only. Extract only the sections Recommended Foods, Food Dosing Strategy, Maintenance, Treatment Foods and Next visit. Leave out the header, demographics, the medication table, and anything with names, date of birth, address, phone or ids. If the notes do not split cleanly into those sections, stop and report. Print the exact text to be sent. Then run it through the route's own prompt and `applyCadence` locally with the local `ANTHROPIC_API_KEY`, writing nothing to the database. Report (a) to (e). Because the medication table is not sent, check (e) can only confirm that no medication is invented and that no drug name from the prompt appears; Symbicort itself cannot be confirmed by this parse. This is a stop for the Project Owner.

- [ ] **Step 7: BRIEF.md.** Replace Current Status, record decisions 12 to 14 and test counts, commit. Hand to Project Owner for on-device QA and UI sign-off. No push of main or the feature branch.

---

## Slice 2: moving maintenance foods between sections (Tasks 18 to 23) — approved 2026-11-30, starts after Project Owner tries build 4

Written 2026-11-30. Criteria: BRIEF.md ticket "Weekly Maintenance Foods tracker", 23 to 26. Spec: "Moving maintenance foods between sections". Ships as build 5. D1 to D5 approved as recommended (2026-11-30), with two amendments: a section absent from the notes leaves that section unchanged, never removed; the appointment date is not part of the visit update (entered by hand). QA may run on the live family account.

Why: build 4 sets targets only on foods already in Weekly. Foods the old parser put in Daily or Recommended cannot reach Weekly without the existing Re-parse, which resets the cycle (`archiveAndStartNewCycle`: dose_state W1D1, cycle start today, skip count 0, ramp cleared, Recommended counts cleared, treatment progress deleted and reseeded).

Global constraints for Tasks 18 to 23:
1. No migration. Sections and cadence live in `schedules.parsed_data`.
2. No write to dose_state, treatment_food_progress, families.reaction_ramp or dose_log from either move path. The only write is `schedules.parsed_data` (plus `families.visit_number`).
3. Treatment foods are never moved, added or removed by these paths.
4. Past days keep their status (snapshot-based classification); tests prove it.
5. Tests live in `lib/`. Run with `npx vitest run`.

Open decisions (Architect, need Project Owner):
- D1 Day of the move. That day is judged by its pre-move snapshot, so a Daily to Weekly move after the day's first check can show the day as "treatment complete" instead of "complete". Recommend: `classifyDoseLogDay` counts a daily food as given under `morning-<name>` or `morning-weekly-<name>`. Pure function; no existing past day changes (a food sits in one section per snapshot).
- D2 Entry point for path 23a. Recommend a new Settings row "Update from visit notes" beside the existing "Re-parse schedule", which stays as the start-over flow.
- D3 What the visit update replaces. Recommend: notes replace Daily, Weekly and Recommended foods and Medications. Treatment foods stay as they are; differences in the notes are listed as "not applied, start a New Cycle to change treatment foods". Visit number: notes win, shown as a row in the diff. Appointment date: not touched. A section missing from the parse (empty or absent array) leaves the current section as it is.
- D4 A grouped food that moves leaves its group (groups cannot mix daily and weekly). Recommend: remove it from the group and say so in the move confirmation and in the diff.
- D5 Recommended gives are counts in `dose_state.recommended_food_counts`, not dated dose_log keys, so a move into or out of Recommended cannot carry this week's gives by name. Options: (a) accept that the moved food's current-week count starts at 0 in its new section, history unchanged; (b) start logging Recommended gives as dose_log keys so the name lookup covers them, a larger change. Recommend (a) for build 5, noted as a limit on criterion 24 for Recommended moves.

Tasks:
- Task 18: `moveMaintenanceFood(schedule, name, to)` in `lib/moveFood.ts` (pure). `to` is Daily, Weekly with a target (1 to 7 or ad hoc), or Recommended with a frequency. Keeps name, dose, unit, prepNote; refuses treatment foods and unknown names; applies D4. Tests first: every source and destination pair, target kept or set, group handling, schedule otherwise unchanged.
- Task 19: past-day safety (D1). Tests first: a snapshot row is classified the same before and after a move in either direction; the move-day case per D1.
- Task 20: Edit Foods "Move" action per maintenance row: section picker (Daily / Weekly with Times per week / Recommended with frequency), applied to the in-memory copy, persisted only on Save. UI sign-off required.
- Task 21: `mergeVisitUpdate(current, parsed)` in `lib/visitUpdate.ts` (pure) and `diffVisitUpdate` producing rows: moved (from, to), added, removed, dose or unit changed, target changed (marking hand-set targets the notes would change), medications changed, treatment differences not applied, visit number and appointment date. Tests first, including a food moving Daily to Weekly with target 3, and each absent or empty section leaving the current one unchanged.
- Task 22: "Update from visit notes" flow (D2): paste, parse via `/api/parse-schedule` (same `applyCadence`), diff screen, Save calls `saveSchedule` only. Tests: the save path writes only `schedules` (source and state assertions, as in `lib/editFoods.cadence.test.ts`). UI sign-off required.
- Task 23: Verification. Reviewer, then QA: every move pair on device on the live family account; cycle start, week, day, buffer, ramp and Recommended counts identical before and after both paths; History for the previous 14 days unchanged; build 5.

## Slice 2a: upcoming visit number and group sections (Tasks 24 to 30) — DRAFT 2026-12-04, awaiting Project Owner go

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix Bug A (the visit label does not say it is the upcoming visit, and Re-parse sets it from the wrong number) and Bug B (a group whose members end up in daily and weekly renders twice), both found on build 5.

**Architecture:** Two pure modules, `lib/visitNumber.ts` and `lib/groups.ts`, each tested first. The parser gains `nextVisitNumber`. NewCycleFlow resolves the upcoming visit, prunes groups, shows both on the review screen and writes them in the existing `families` update. Rendering gets one rule: a list emits a group only when all of the group's members are in that list.

**Tech Stack:** Next.js App Router, TypeScript, Vitest (pure tests only; no jsdom), Supabase.

**Spec:** `docs/superpowers/specs/2026-12-04-upcoming-visit-and-group-sections-design.md`

## Global Constraints (Slice 2a)
- No schema migration. Columns used: `families.visit_number` (text), `families.food_groups` (jsonb).
- New writes only to `families.visit_number` and `families.food_groups`. No new writes to `dose_state`, `treatment_food_progress`, `families.reaction_ramp` or `dose_log`.
- Past days: no dose_log row or snapshot changes.
- Visit number is free text. Plus-one only for a purely numeric value ("11" or "Visit 11").
- No live family data is touched by Dev or QA before Project Owner's go. Product name is "Tip Pal".
- Ships in build 6 with Slice 2. Slice 2a runs before Slice 2, because Slice 2 Tasks 20 and 22 reuse `pruneGroups` and `resolveUpcomingVisit`.

### Task 24: `lib/visitNumber.ts` (pure)

**Files:**
- Create: `lib/visitNumber.ts`
- Test: `lib/visitNumber.test.ts`

**Interfaces:**
- Produces:
  - `cleanVisitText(v: unknown): string | undefined`
  - `suggestNextVisit(prev: string | null | undefined): string | null`
  - `type VisitSource = "notes" | "suggested" | "kept" | "none"`
  - `resolveUpcomingVisit(fromNotes: string | undefined, previous: string | null, variant: "new-cycle" | "re-parse"): { value: string | null; source: VisitSource }`
  - `formatVisit(v: string): string` (numeric "12" becomes "Visit 12", otherwise unchanged)
  - `upcomingVisitLabel(v: string | null): string | null` ("Next: Visit 12")

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest"
import { cleanVisitText, suggestNextVisit, resolveUpcomingVisit, formatVisit, upcomingVisitLabel } from "./visitNumber"

describe("cleanVisitText", () => {
  it.each([
    ["12", "12"], [" #12 ", "12"], ["Visit #12", "12"], ["Tolerance Visit 1", "Tolerance Visit 1"],
    ["", undefined], ["   ", undefined], [12, undefined], [null, undefined],
  ])("%j", (input, out) => expect(cleanVisitText(input)).toBe(out))
})

describe("suggestNextVisit", () => {
  it.each([
    ["11", "12"], ["Visit 11", "12"], ["visit #9", "10"],
    ["Tolerance Visit 1", null], ["Remission Visit 2", null], ["Annual Remission Visits", null],
    ["Launch", null], ["", null], [null, null], [undefined, null],
  ])("%j", (prev, out) => expect(suggestNextVisit(prev)).toBe(out))
})

describe("resolveUpcomingVisit", () => {
  it("uses the notes first", () => {
    expect(resolveUpcomingVisit("12", "11", "new-cycle")).toEqual({ value: "12", source: "notes" })
    expect(resolveUpcomingVisit("Tolerance Visit 1", "20", "re-parse")).toEqual({ value: "Tolerance Visit 1", source: "notes" })
  })
  it("New Cycle without notes suggests previous plus one, numeric only", () => {
    expect(resolveUpcomingVisit(undefined, "11", "new-cycle")).toEqual({ value: "12", source: "suggested" })
    expect(resolveUpcomingVisit(undefined, "Tolerance Visit 1", "new-cycle")).toEqual({ value: null, source: "none" })
  })
  it("Re-parse without notes keeps the previous value (DA1)", () => {
    expect(resolveUpcomingVisit(undefined, "12", "re-parse")).toEqual({ value: "12", source: "kept" })
    expect(resolveUpcomingVisit(undefined, "Remission Visit 2", "re-parse")).toEqual({ value: "Remission Visit 2", source: "kept" })
  })
  it("no notes and no previous is blank", () => {
    expect(resolveUpcomingVisit(undefined, null, "new-cycle")).toEqual({ value: null, source: "none" })
    expect(resolveUpcomingVisit(undefined, null, "re-parse")).toEqual({ value: null, source: "none" })
  })
})

describe("labels", () => {
  it("names the upcoming visit", () => {
    expect(formatVisit("12")).toBe("Visit 12")
    expect(formatVisit("Tolerance Visit 1")).toBe("Tolerance Visit 1")
    expect(upcomingVisitLabel("12")).toBe("Next: Visit 12")
    expect(upcomingVisitLabel("Annual Remission Visits")).toBe("Next: Annual Remission Visits")
    expect(upcomingVisitLabel(null)).toBeNull()
  })
})
```

- [ ] **Step 2: Run the test to verify it fails.** Run: `npx vitest run lib/visitNumber.test.ts`. Expected: FAIL, the module is not found.

- [ ] **Step 3: Write the minimal implementation**

```ts
// families.visit_number holds the UPCOMING visit (spec 2026-12-04).
export type VisitSource = "notes" | "suggested" | "kept" | "none"

export function cleanVisitText(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined
  const t = v.trim().replace(/^visit\s*#?\s*(?=\d+$)/i, "").replace(/^#\s*/, "").trim()
  return t || undefined
}

export function suggestNextVisit(prev: string | null | undefined): string | null {
  const m = (prev ?? "").trim().match(/^(?:visit\s*#?\s*)?(\d+)$/i)
  return m ? String(Number(m[1]) + 1) : null
}

export function resolveUpcomingVisit(
  fromNotes: string | undefined,
  previous: string | null,
  variant: "new-cycle" | "re-parse"
): { value: string | null; source: VisitSource } {
  const notes = cleanVisitText(fromNotes)
  if (notes) return { value: notes, source: "notes" }
  const prev = cleanVisitText(previous ?? undefined)
  if (variant === "re-parse") return prev ? { value: prev, source: "kept" } : { value: null, source: "none" }
  const s = suggestNextVisit(prev)
  return s ? { value: s, source: "suggested" } : { value: null, source: "none" }
}

export function formatVisit(v: string): string {
  return /^\d+$/.test(v.trim()) ? `Visit ${v.trim()}` : v.trim()
}

export function upcomingVisitLabel(v: string | null): string | null {
  return v && v.trim() ? `Next: ${formatVisit(v)}` : null
}
```

- [ ] **Step 4: Run the test to verify it passes.** Run: `npx vitest run lib/visitNumber.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit.** `git add lib/visitNumber.ts lib/visitNumber.test.ts && git commit -m "feat(visit): upcoming visit resolver"`

### Task 25: Parser captures the next visit

**Files:**
- Modify: `app/api/parse-schedule/route.ts` (schema block near line 61, rules near line 98, response at the `applyCadence(parsed)` return)
- Modify: `lib/types.ts` (`ParsedSchedule`)
- Test: `lib/visitNumber.test.ts` (`cleanVisitText` already covers the sanitizing); add `lib/parsePrompt.visit.test.ts` (source check)

**Interfaces:**
- Consumes: `cleanVisitText` (Task 24).
- Produces: `ParsedSchedule.nextVisitNumber?: string`.

- [ ] **Step 1: Write the failing test** (`lib/parsePrompt.visit.test.ts`)

```ts
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const src = readFileSync(join(__dirname, "../app/api/parse-schedule/route.ts"), "utf8")

describe("parser: next visit", () => {
  it("asks for nextVisitNumber from an explicit next-visit line only", () => {
    expect(src).toContain('"nextVisitNumber"')
    expect(src).toMatch(/Next visit: \(Visit #12\)/)
    expect(src).toMatch(/nextVisitNumber[^\n]*[Oo]mit/)
  })
  it("sanitizes it in app code before returning", () => {
    expect(src).toMatch(/nextVisitNumber: cleanVisitText\(/)
  })
})
```

- [ ] **Step 2: Run it.** `npx vitest run lib/parsePrompt.visit.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - In `lib/types.ts`, add to `ParsedSchedule`: `nextVisitNumber?: string`.
  - In the prompt schema block, after `"visitNumber"`, add: `"nextVisitNumber": "string — the NEXT visit, only from an explicit next-visit line (e.g. 'Next visit: (Visit #12)' → '12', 'Next visit: Tolerance Visit 1' → 'Tolerance Visit 1'). Omit if the notes do not name the next visit.",`
  - In the parsing rules, add: `- nextVisitNumber: only from a line that names the next or upcoming visit, e.g. "Next visit: (Visit #12)" → "12". Never derive it from the current visit number. Omit if not present.`
  - Change the response to: `return NextResponse.json({ schedule: { ...applyCadence(parsed), nextVisitNumber: cleanVisitText((parsed as { nextVisitNumber?: unknown }).nextVisitNumber) } }, { headers: cors })`, and import `cleanVisitText` from `@/lib/visitNumber`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -am "feat(parse): capture next visit number"`
- Real-notes check (QA, Task 30): needs the 11/16 PDF in this session's scratchpad. Send food sections plus the next-visit line only, then delete the copy.

### Task 26: `lib/groups.ts` and the render rule (pure)

**Files:**
- Create: `lib/groups.ts`
- Modify: `lib/morningItems.ts` (`buildGroupedItems`)
- Test: `lib/groups.test.ts`, `lib/morningItems.test.ts` (add cases)

**Interfaces:**
- Produces:
  - `type GroupRemovalReason = "split" | "missing"`
  - `pruneGroups(groups: FoodGroup[], schedule: ParsedSchedule): { kept: FoodGroup[]; removed: { group: FoodGroup; reason: GroupRemovalReason }[] }`
  - `groupRemovalMessage(r: { group: FoodGroup; reason: GroupRemovalReason }): string`
  - `foodSection(name: string, schedule: ParsedSchedule): "daily" | "weekly" | null`

- [ ] **Step 1: Write the failing tests** (`lib/groups.test.ts`)

```ts
import { describe, it, expect } from "vitest"
import { pruneGroups, groupRemovalMessage, foodSection } from "./groups"
import { FoodGroup, ParsedSchedule } from "./types"

const m = (name: string) => ({ name, dose: 1, unit: "tsp", capped: false, prepNote: null })
const w = (name: string) => ({ name, dose: 1, unit: "tsp", prepNote: null, cadence: { kind: "minPerWeek" as const, count: 3 } })
const sched = (daily: string[], weekly: string[]): ParsedSchedule =>
  ({ maintenanceFoods: daily.map(m), weeklyFoods: weekly.map(w), treatmentFoods: [], recommendedFoods: [], medications: [] })
const g = (id: string, name: string, foodNames: string[]): FoodGroup => ({ id, name, foodNames, sortOrder: 0 })

describe("pruneGroups", () => {
  it("keeps an all-daily and an all-weekly group", () => {
    const s = sched(["Egg", "Jam"], ["Sesame", "Flax"])
    const groups = [g("a", "Breakfast", ["Egg", "Jam"]), g("b", "Seeds", ["Sesame", "Flax"])]
    expect(pruneGroups(groups, s)).toEqual({ kept: groups, removed: [] })
  })
  it("removes a group split across daily and weekly (Jammy)", () => {
    const s = sched(["Strawberry Jam"], ["Peanut Butter"])
    const jammy = g("j", "Jammy", ["Strawberry Jam", "Peanut Butter"])
    expect(pruneGroups([jammy], s)).toEqual({ kept: [], removed: [{ group: jammy, reason: "split" }] })
  })
  it("removes a group with a member no longer in the plan", () => {
    const s = sched(["Egg"], [])
    const grp = g("a", "Breakfast", ["Egg", "Jam"])
    expect(pruneGroups([grp], s).removed).toEqual([{ group: grp, reason: "missing" }])
  })
  it("matches names exactly (DB1)", () => {
    const s = sched(["Jam (strawberry)", "Egg"], [])
    expect(pruneGroups([g("a", "B", ["Jam", "Egg"])], s).removed[0].reason).toBe("missing")
  })
  it("treats an empty group as missing", () => {
    expect(pruneGroups([g("e", "Empty", [])], sched(["Egg"], [])).removed[0].reason).toBe("missing")
  })
  it("ignores recommended, treatment and medication sections for membership", () => {
    const s = { ...sched(["Egg"], []), recommendedFoods: [{ name: "Jam", dose: 1, unit: "tsp", frequencyPerWeek: "3-5" }] }
    expect(pruneGroups([g("a", "B", ["Egg", "Jam"])], s).removed[0].reason).toBe("missing")
  })
  it("returns new arrays and never mutates the input", () => {
    const groups = [g("a", "B", ["Egg"])]
    const copy = JSON.parse(JSON.stringify(groups))
    pruneGroups(groups, sched([], []))
    expect(groups).toEqual(copy)
  })
})

describe("groupRemovalMessage", () => {
  it("explains each reason", () => {
    expect(groupRemovalMessage({ group: g("j", "Jammy", []), reason: "split" }))
      .toBe('Group "Jammy" was removed because its foods are now in different sections. Recreate it if you want it.')
    expect(groupRemovalMessage({ group: g("j", "Jammy", []), reason: "missing" }))
      .toBe('Group "Jammy" was removed because some of its foods are no longer in the plan. Recreate it if you want it.')
  })
})

describe("foodSection", () => {
  it("names the section", () => {
    const s = sched(["Egg"], ["Sesame"])
    expect(foodSection("Egg", s)).toBe("daily")
    expect(foodSection("Sesame", s)).toBe("weekly")
    expect(foodSection("Nope", s)).toBeNull()
  })
})
```

Add to `lib/morningItems.test.ts`:

```ts
describe("split groups never render as a group (Bug B)", () => {
  const split: FoodGroup = { id: "g-split", name: "Jammy", foodNames: ["Jam", "Sesame"], sortOrder: 2 }
  it("daily list renders the daily member as a standalone row", () => {
    const items = buildMorningItems([milk, jam], [split])
    expect(items.map(i => i.type)).toEqual(["standalone", "standalone"])
  })
  it("weekly list renders the weekly member as a standalone row", () => {
    const items = buildWeeklyItems([sesame, hemp], [split])
    expect(items.map(i => i.type)).toEqual(["standalone", "standalone"])
  })
  it("a group with a stale member renders its present members standalone", () => {
    const stale: FoodGroup = { id: "g-stale", name: "Old", foodNames: ["Egg", "Gone"], sortOrder: 3 }
    expect(buildMorningItems([egg], [stale])[0].type).toBe("standalone")
  })
  it("a whole group still renders once", () => {
    const items = buildMorningItems([egg, milk, jam], [dailyGroup])
    expect(items.filter(i => i.type === "group")).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run** `npx vitest run lib/groups.test.ts lib/morningItems.test.ts`. Expected: FAIL (module missing; split cases currently emit a group).
- [ ] **Step 3: Implement** `lib/groups.ts`

```ts
import { FoodGroup, ParsedSchedule } from "./types"

export type GroupRemovalReason = "split" | "missing"

export function foodSection(name: string, schedule: ParsedSchedule): "daily" | "weekly" | null {
  if (schedule.maintenanceFoods.some(f => f.name === name)) return "daily"
  if (schedule.weeklyFoods.some(f => f.name === name)) return "weekly"
  return null
}

// Spec 2026-12-04: keep a group only if every member is present and all are in one section.
export function pruneGroups(groups: FoodGroup[], schedule: ParsedSchedule) {
  const kept: FoodGroup[] = []
  const removed: { group: FoodGroup; reason: GroupRemovalReason }[] = []
  for (const group of groups) {
    const sections = group.foodNames.map(n => foodSection(n, schedule))
    if (sections.length === 0 || sections.includes(null)) removed.push({ group, reason: "missing" })
    else if (new Set(sections).size > 1) removed.push({ group, reason: "split" })
    else kept.push(group)
  }
  return { kept, removed }
}

export function groupRemovalMessage({ group, reason }: { group: FoodGroup; reason: GroupRemovalReason }): string {
  const why = reason === "split"
    ? "its foods are now in different sections"
    : "some of its foods are no longer in the plan"
  return `Group "${group.name}" was removed because ${why}. Recreate it if you want it.`
}
```

In `lib/morningItems.ts`, change the comment and the group branch of `buildGroupedItems`:

```ts
// A group is emitted once, at its first member's position, and only when ALL
// of its members are in `foods`. A group split across daily and weekly, or
// with a member no longer in the plan, renders its present members as
// standalone rows, so it can never appear in two sections (Bug B, 2026-12-04).
    const group = foodToGroup.get(food.name)
    const whole = group && group.foodNames.every(n => foods.some(f => f.name === n))
    if (!group || !whole) {
      items.push({ type: "standalone", food, prefix })
      continue
    }
```

- [ ] **Step 4: Run** `npx vitest run`. Expected: all pass. Existing `weeklyFoods.qa.test.ts` and `schedule.test.ts` group cases still pass, because their groups are whole.
- [ ] **Step 5: Commit.** `git commit -am "fix(groups): prune and never render split groups"`

### Task 27: Cycle write carries visit and groups

**Files:**
- Modify: `lib/supabase.ts` (`archiveAndStartNewCycle`, lines 484 to 557)
- Test: `lib/cycleFamiliesUpdate.test.ts`

**Interfaces:**
- Produces:
  - `buildCycleFamiliesUpdate(previousCycles: object[], visitNumber: string | null, appointmentDate: string | null, foodGroups: FoodGroup[] | null): Record<string, unknown>` (exported, pure)
  - `archiveAndStartNewCycle(current, next, visitNumber, appointmentDate, foodGroups: FoodGroup[] | null)`. The new 5th parameter means: null leaves `food_groups` untouched.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { buildCycleFamiliesUpdate } from "./supabase"

describe("cycle families update", () => {
  it("writes food_groups only when given", () => {
    expect(Object.keys(buildCycleFamiliesUpdate([], "12", null, [])).sort())
      .toEqual(["food_groups", "next_appointment_date", "previous_cycles", "reaction_ramp", "visit_number"])
    expect(Object.keys(buildCycleFamiliesUpdate([], "12", null, null))).not.toContain("food_groups")
  })
  it("adds no new writes to dose_state, progress, ramp or dose_log", () => {
    const src = readFileSync(join(__dirname, "supabase.ts"), "utf8")
    const fn = src.slice(src.indexOf("export async function archiveAndStartNewCycle"), src.indexOf("export async function", src.indexOf("export async function archiveAndStartNewCycle") + 10))
    expect(fn.match(/\.from\("/g)).toHaveLength(4) // families select, families update, schedules upsert, dose_state upsert: unchanged
  })
})
```

The count of 4 is today's number of table calls in `archiveAndStartNewCycle`, so the test proves no new table is written.

- [ ] **Step 2: Run it.** Expected: FAIL, `buildCycleFamiliesUpdate` is not exported.
- [ ] **Step 3: Implement.** Extract the existing `families` update object into `buildCycleFamiliesUpdate`, keeping `clearedRamp` exactly as it is today, and add `...(foodGroups ? { food_groups: foodGroups } : {})`. Add the 5th parameter to `archiveAndStartNewCycle` and pass it through. The dose_state upsert is unchanged.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "feat(cycle): write pruned groups and upcoming visit in the families update"`

### Task 28: Review screen, confirm, Today label, Settings field (UI, sign-off required)

**Files:**
- Modify: `components/NewCycleFlow.tsx` (load at lines 63 to 90; `handleConfirm` at lines 121 to 148; review card at lines 335 to 363; success at lines 550 to 575)
- Modify: `components/DailyView.tsx:273`
- Modify: `app/settings/page.tsx` (move the "Visit number" row from lines 514 to 523 to directly after "Next appointment", lines 408 to 418)
- Test: `lib/newCycleFlow.visit.test.ts` (source checks)

**Interfaces:**
- Consumes: `resolveUpcomingVisit`, `formatVisit`, `upcomingVisitLabel` (Task 24); `pruneGroups`, `groupRemovalMessage` (Task 26); `archiveAndStartNewCycle(..., foodGroups)` (Task 27); `fetchVisitNumber`, `fetchFoodGroups` (existing).

- [ ] **Step 1: Write the failing source checks**

```ts
import { describe, it, expect } from "vitest"
import { readFileSync } from "node:fs"
import { join } from "node:path"
const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")

describe("NewCycleFlow wiring", () => {
  const src = read("components/NewCycleFlow.tsx")
  it("resolves the upcoming visit with the variant and stored value", () => {
    expect(src).toMatch(/resolveUpcomingVisit\(parsedSchedule\.nextVisitNumber, previousVisit, variant\)/)
    expect(src).not.toMatch(/parsedSchedule\.visitNumber \?\? null,/)
  })
  it("prunes groups and passes the kept groups to the archive", () => {
    expect(src).toMatch(/pruneGroups\(storedGroups, parsedSchedule\)/)
    expect(src).toMatch(/archiveAndStartNewCycle\([\s\S]*?groupPrune\.kept\s*\)/)
    expect(src).toContain("groupRemovalMessage(")
  })
  it("labels the visit as upcoming", () => {
    expect(src).toContain("Upcoming visit")
    expect(src).not.toContain("Visit transition")
  })
})
describe("Today and Settings labels", () => {
  it("Today header uses the upcoming label", () => {
    expect(read("components/DailyView.tsx")).toContain("upcomingVisitLabel(visitNumber)")
  })
  it("Settings shows Upcoming visit right after Next appointment", () => {
    const s = read("app/settings/page.tsx")
    const appt = s.indexOf(">Next appointment<"), visit = s.indexOf(">Upcoming visit<")
    expect(appt).toBeGreaterThan(-1)
    expect(visit).toBeGreaterThan(appt)
    expect(s.slice(appt, visit)).not.toContain("Travel")
  })
})
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**
  - NewCycleFlow load: also fetch `fetchVisitNumber()` into `previousVisit` and `fetchFoodGroups()` into `storedGroups` (both `.catch(() => null / [])`).
  - Derived values: `const upcoming = parsedSchedule ? resolveUpcomingVisit(parsedSchedule.nextVisitNumber, previousVisit, variant) : null` and `const groupPrune = parsedSchedule ? pruneGroups(storedGroups, parsedSchedule) : { kept: [], removed: [] }`.
  - `handleConfirm`: `archiveAndStartNewCycle(currentSchedule, parsedSchedule, upcoming?.value ?? null, appointmentDate || null, groupPrune.kept)`.
  - Review card: replace "Visit transition" with a card titled "Upcoming visit", showing `upcoming.value ? formatVisit(upcoming.value) : "Not set"`, plus one line by source:
    - notes: "From the notes"
    - suggested: "Suggested: last visit plus one. Change it in Settings."
    - kept: "Unchanged. Change it in Settings."
    - none: "Enter it in Settings, next to the appointment date."
    - The "Resets to Week 1, Day 1" line stays.
  - Review: when `groupPrune.removed.length > 0`, a "Groups" card lists `groupRemovalMessage(r)` per removed group, in the existing card style.
  - Success screen: the title becomes `upcoming?.value ? \`${formatVisit(upcoming.value)} is next\` : "New cycle is live"`, and the summary row label "Visit" becomes "Upcoming visit". The legend rows keep using `formatVisitLabel`.
  - DailyView 273: `{upcomingVisitLabel(visitNumber) ? \`${upcomingVisitLabel(visitNumber)} · \` : ""}Week ...`. The appointment-day banner at line 456 stays.
  - Settings: move the visit row under "Next appointment" with a `RowDivider`, label "Upcoming visit", placeholder "e.g. 12 or Tolerance Visit 1". Saving still goes through `saveOtherFields`.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit && npm run lint`. Expected: all clean.
- [ ] **Step 5: Commit.** `git commit -am "feat(visit): upcoming visit on review, Today and Settings; group removals on review"`

### Task 29: Settings → Food groups blocks mixed groups (UI, sign-off required)

**Files:**
- Modify: `components/GroupsManager.tsx`
- Test: `lib/groups.test.ts` (add `allowedForGroup`)

**Interfaces:**
- Produces: `allowedForGroup(memberNames: string[], candidate: string, schedule: ParsedSchedule): boolean` in `lib/groups.ts`.

- [ ] **Step 1: Write the failing test**

```ts
import { allowedForGroup } from "./groups"
describe("allowedForGroup", () => {
  const s = sched(["Egg", "Jam"], ["Sesame"])
  it("any food can start a group", () => expect(allowedForGroup([], "Sesame", s)).toBe(true))
  it("same section is allowed", () => expect(allowedForGroup(["Egg"], "Jam", s)).toBe(true))
  it("the other section is blocked", () => expect(allowedForGroup(["Egg"], "Sesame", s)).toBe(false))
  it("a food already in the group stays toggleable", () => expect(allowedForGroup(["Egg", "Sesame"], "Sesame", s)).toBe(true))
})
```

- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement**

```ts
export function allowedForGroup(memberNames: string[], candidate: string, schedule: ParsedSchedule): boolean {
  if (memberNames.includes(candidate)) return true
  const first = memberNames.map(n => foodSection(n, schedule)).find(s => s !== null)
  return !first || foodSection(candidate, schedule) === first
}
```

In `GroupsManager`, for both the create and edit checkbox lists, set `disabled={inOtherGroup || !allowedForGroup(members, foodName, schedule)}`. Show a muted "(weekly)" or "(daily)" after a food disabled for this reason.
- [ ] **Step 4: Run** `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -am "fix(groups): one section per group in Settings"`

### Task 30: Verification

- Reviewer against the spec and this plan.
- QA permutations:
  - **Visit source:** notes, suggested, kept and none, for each of New Cycle and Re-parse.
  - **Visit values:** numeric, "Visit 11", Tolerance Visit N, Remission Visit N and Annual Remission Visits.
  - **Edits:** a hand edit in Settings survives a reload, and is replaced only by a later confirm.
  - **Groups:** kept daily, kept weekly, split, missing member, empty group, mixed hand-made group created before the fix (renders standalone in both sections), and a past day before the split (rendered from its snapshot, with the group whole while it exists).
  - **Untouched state:** dose_state, treatment_food_progress, reaction_ramp and dose_log for the last 14 days are identical before and after, apart from the existing confirm reset.
- Real parse of the 11/16 notes for `nextVisitNumber` once the PDF is in the scratchpad. Delete the copy afterward.
- On-device check on the live family account after Project Owner's go. Re-parse should show "Upcoming visit: Visit 12 (From the notes)" and a Groups card naming Jammy. Today should show "Next: Visit 12" and Jammy should not appear twice.
- UI sign-off required for Tasks 28 and 29.
