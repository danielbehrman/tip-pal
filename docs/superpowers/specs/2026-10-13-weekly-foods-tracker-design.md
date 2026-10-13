# Weekly Maintenance Foods Tracker — Design

**Date:** 2026-10-13
**Status:** Approved design (Project Owner, 2026-10-13). Source of product decisions: BRIEF.md backlog entry "Weekly Maintenance Foods tracker".

## Problem

Weekly foods only render on cycle Day 7 (`MorningSection.tsx` `showWeekly = currentDay === 7`, `DayEditor.tsx`, `classifyDoseLogDay`). Families give them on a fixed weekday (or spread across several days) that rarely lines up with Day 7. There is no way to log them on any other day.

## Product rules (from Project Owner)

1. Every day's Morning section shows a collapsed, expandable **"Weekly maintenance foods"** row.
2. Expanded, it lists each weekly food (and food groups containing weekly foods) with a checkbox meaning **"given today"**.
3. A food counts as **given this week** iff at least one day in the current week has it checked.
4. The header checkbox is **derived and read-only**: checked iff every weekly food is given this week.
5. A food given on an earlier day of the week shows a done tint and a "Given Sun" / "Given Sun, Tue" tag on later days; its "given today" box stays empty. Tapping it records an additional give for today.
6. Unchecking removes only that day's give. If another day this week still has it, it stays given.
7. The week resets on treatment **Day 1** of each week (treatment position, not calendar week). If position freezes (reaction ramp, skipped days) the week stretches until the next Day 1 — accepted.
8. Weekly foods never affect a day's History status / `is_skipped` / position / buffer.
9. Past days within the week are editable via DayEditor, and those edits count toward the week.
10. Groups: a group's check writes that day's give for each of its weekly members. Checking it again on another day just adds another give. Unchecking removes only that day's gives.

## Architecture (Approach A — no migration)

### Storage

No schema change. A give is the existing key `morning-weekly-<food name>` = `true` in that calendar day's `dose_log.checked_foods`, written by the existing per-key atomic `upsert_checked_food` RPC (Today) or `updateDoseLogCheckedFoods` (DayEditor). This is the same path every other checkbox uses, so it inherits the concurrency safety from the Auto-Save/Nightly Finalization redesign.

Rejected: a new `weekly_food_gives` table (second source of truth, migration, dual-write drift) and a week map on `dose_state` (known cross-device full-replace race).

### Week window — `getWeekWindow`

Pure function in `lib/schedule.ts`:

```ts
getWeekWindow(rows: DoseLogDay[], targetDate: string, targetWeek: number, cycleStartDate: string): DoseLogDay[]
```

- Consider only rows with `doseDate >= cycleStartDate`, sorted ascending by `doseDate`.
- The window is the maximal run of consecutive rows (in that sorted list; calendar gaps between rows are ignored, not treated as boundaries) that contains `targetDate`'s position and where every row has `week === targetWeek`.
- If no row exists for `targetDate` (e.g. Today before its first tap), the run is anchored at where `targetDate` would sort, and the target day contributes no gives unless overlaid by the caller.
- Walks both backward and forward from the target (forward matters for past days in a past week).

### Weekly status — `getWeeklyFoodStatus`

Pure function in `lib/schedule.ts`:

```ts
interface WeeklyFoodStatus {
  givenDates: Map<string, string[]>   // food name → ascending doseDates with a give
  allGiven: boolean                    // every schedule weekly food has ≥1 give
}
getWeeklyFoodStatus(windowRows: DoseLogDay[], weeklyFoods: WeeklyFood[]): WeeklyFoodStatus
```

- Uses the **current** schedule's `weeklyFoods` (the list the family is giving now), matching by key `morning-weekly-<name>`.
- `allGiven` is `false` when `weeklyFoods` is empty (the section is not rendered in that case anyway).

Callers overlay the live/draft checks for the target day onto its row before calling (Today: `doseState.checkedFoods`; DayEditor: its `draft`).

### Data flow

- **Today tab (`app/daily/page.tsx`)**: the load effect already fetches `existingDays` for `cycleStartDate..yesterday`. Keep that full list in new state `cycleDays` (not just the 10-day `pastDays` slice — a stretched week can exceed 10 days). If that fetch failed (`existingFetchFailed`), `cycleDays` is `null` → weekly section shows a neutral "Couldn't load this week" state, never a false unchecked header.
- **DailyView** computes the window for the viewed day: Today → rows + a synthetic/overlaid today row with `week = treatmentAnchor.week` and live `checkedFoods`; Past → that row's `week`; Upcoming → section shown collapsed and disabled with no status.
- **DayEditor** fetches `fetchDoseLogDaysInRange(addDays(date, -60), addDays(date, 60))` on open, overlays `draft` onto the entry's row, and computes status for `entry.week`. Fetch failure → same neutral error state, checkboxes still editable for that day.

### UI

New component `components/WeeklyFoodsSection.tsx`, rendered at the bottom of the Morning section (after maintenance foods, before morning meds) in both MorningSection and DayEditor:

- Rendered only if `schedule.weeklyFoods.length > 0`.
- Collapsed by default (local `useState`, not persisted). Header: title, "N of M this week", read-only check (not focusable/tappable, `aria-disabled`).
- Rows: standalone weekly foods use `FoodItem` (`isWeekly`), groups containing weekly foods use `FoodGroupRow` restricted to their weekly members. Each row's checkbox = given today (`checkedFoods[key]`). A food given on another day in the window gets a done tint plus a "Given Sun, Tue" tag (weekday short names of `givenDates`, excluding the target day).
- Disabled on Upcoming and on read-only Past views in the Today tab, matching existing behavior.

### Changes to existing code

- `buildMorningItems`: the main maintenance list no longer emits standalone weekly items. A group that has both maintenance and weekly members keeps all members in the main list every day (so checking it records the weekly gives — rule 10). Remove the `showWeekly`/Day-7 parameter.
- `MorningSection`: drop `showWeekly = currentDay === 7`; render `WeeklyFoodsSection`.
- `DayEditor`: drop `entry.day === 7` gating for rows and items; render `WeeklyFoodsSection`. Weekly keys excluded from any status/`is_skipped` computation.
- `classifyDoseLogDay`: remove the Day-7 weekly keys from `maintenanceKeys` (rule 8).
- Copy: `app/edit-foods/page.tsx` "Weekly foods (Day 7)" → "Weekly foods". BRIEF.md Execution Note "Shown in the morning section on Day 7 only" updated. Parser prompt (`app/api/parse-schedule/route.ts`) unchanged.

## Edge cases

- **Schedule with weekly foods but no treatment foods:** position stays week 1 forever, so the week never resets. **Gap — needs Project Owner decision** (see Open question).
- **Weekly food removed from schedule mid-week:** ignored (current schedule list drives status). Added mid-week: starts with zero gives.
- **New cycle reset:** `cycleStartDate` boundary excludes prior-cycle rows.
- **Group bulk-check** fires multiple synchronous `onCheck`s — already handled by existing per-key RPC and ref-based credit.
- **Cross-category credit** for weekly keys: unchanged.

## Testing

- Unit (vitest, `lib/schedule.test.ts`): `getWeekWindow` — single week, week boundary both directions, frozen/stretched week >10 days, calendar gaps, prior-cycle exclusion, missing target row. `getWeeklyFoodStatus` — split across days, uncheck with another give remaining, uncheck sole give, empty list, removed/added foods. `classifyDoseLogDay` — Day 7 weekly keys no longer affect status. `buildMorningItems` — no standalone weekly items; mixed groups keep weekly members.
- QA permutations: give all on one day; split across 3 days; uncheck on later day with/without earlier give; group check/uncheck; DayEditor past-day edit in same week; week rollover at Day 1; frozen-position week; fetch failure state; Upcoming/Past read-only.

## Open question

1. **No-treatment-food schedules** never reach a new Day 1. Options: (a) accept — weekly tracking never resets for such schedules; (b) fall back to 7-day blocks from `cycleStartDate` when the schedule has no treatment foods.
