# Weekly Maintenance Foods Tracker: Design

**Date:** 2026-10-13
**Status:** Approved design (Project Owner, 2026-10-13). Revised 2026-10-17 (repeat-give confirmation, rule 5 option b). Source of product decisions: BRIEF.md backlog entry "Weekly Maintenance Foods tracker".

## Problem

Weekly foods only render on cycle Day 7 (`MorningSection.tsx` `showWeekly = currentDay === 7`, `DayEditor.tsx`, `classifyDoseLogDay`). Families give them on a fixed weekday (or spread across several days) that rarely lines up with Day 7. There is no way to log them on any other day.

## Product rules (from Project Owner)

1. Every day's Morning section shows a collapsed, expandable **"Weekly maintenance foods"** row.
2. Expanded, it lists each weekly food (and food groups containing weekly foods) with a checkbox meaning **"given today"**.
3. A food counts as **given this week** iff at least one day in the current week has it checked.
4. The header shows a derived, read-only count badge ("N of M this week"). It shows done only when every weekly food is given this week.
5. A food given on an earlier day of the week shows a done tint and a "Given Sun" / "Given Sun, Tue" tag on later days; its "given today" box stays empty. Tapping it opens a confirmation: "Already given Sun, Tue. Record another?" (weekday names of that food's gives on other days in the week window) with Record and Cancel. Record writes a give for today. Cancel leaves the box unchecked and writes nothing.
   1. The confirmation appears only when adding a give to a food that already has a give on another day in the current week window. The first give of the week never prompts.
   2. Unchecking never prompts.
   3. Same behavior in the Today tab and in DayEditor.
   4. If the week's rows failed to load (the "Couldn't load this week" state), there is nothing to compare against, so the check writes without a prompt.
6. Unchecking removes only that day's give. If another day this week still has it, it stays given.
7. The week resets on treatment **Day 1** of each week (treatment position, not calendar week). If position freezes (reaction ramp, skipped days) the week stretches until the next Day 1. This is accepted.
8. Weekly foods never affect a day's History status / `is_skipped` / position / buffer.
9. Past days within the week are editable via DayEditor, and those edits count toward the week.
10. Groups are either all weekly or all daily; none mix. Tapping a weekly group's checkbox never prompts:
   1. If any member has no give this week and is not checked today, the tap writes a give for today for each of those members only. Members already given this week are left alone.
   2. Otherwise, if any member is checked today, the tap removes today's gives for every member. Other days' gives are untouched.
   3. Otherwise (every member was given on another day this week and none today), the tap does nothing. To record another give, expand the group and tap the member, which prompts as in rule 5. ⚠️ GAP: this sub-case is not in the Project Owner's 2026-10-17 decision; proposed behavior, needs confirmation.
   4. Tapping an individual member inside an expanded weekly group prompts exactly like a standalone weekly food (rule 5).

## Non-goals

- "Given" is binary per food per day. Partial doses and dose amounts are not tracked.

## Architecture (Approach A, no migration)

### Storage

No schema change. A give is the existing key `morning-weekly-<food name>` = `true` in that calendar day's `dose_log.checked_foods`, written by the existing per-key atomic `upsert_checked_food` RPC (Today) or `updateDoseLogCheckedFoods` (DayEditor). This is the same path every other checkbox uses, so it inherits the concurrency safety from the Auto-Save/Nightly Finalization redesign.

Rejected: a new `weekly_food_gives` table (second source of truth, migration, dual-write drift) and a week map on `dose_state` (known cross-device full-replace race).

### Week window: `getWeekWindow`

Pure function in `lib/schedule.ts`. Signature: `getWeekWindow(rows, targetDate, targetWeek, cycleStartDate)`, returning the window's `DoseLogDay[]`.

- Consider only rows on the same side of `cycleStartDate` as `targetDate` (so a prior-cycle day opened in DayEditor still gets its own week), sorted ascending by `doseDate`.
- An auto-filled gap row (`isSyntheticGapTimestamp`) with no weekly gives is skipped over, not treated as a boundary, because its stored `week` can be wrong. The target row itself is always kept. An auto-filled row that has gives keeps its stored `week` (accepted gap, plan Architect decision 1).
- The window is the maximal run of consecutive rows (in that sorted list; calendar gaps between rows are ignored, not treated as boundaries) that contains `targetDate`'s position and where every row has `week === targetWeek`.
- If no row exists for `targetDate` (e.g. Today before its first tap), the run is anchored at where `targetDate` would sort, and the target day contributes no gives unless overlaid by the caller.
- Walks both backward and forward from the target (forward matters for past days in a past week).

### Weekly status: `getWeeklyFoodStatus`

Pure function in `lib/schedule.ts`. Signature: `getWeeklyFoodStatus(windowRows, weeklyFoods)`, returning a `WeeklyFoodStatus` with four fields:

1. `givenDates`: food name to ascending dose dates with a give.
2. `givenCount`: how many weekly foods have at least one give.
3. `total`: how many weekly foods the schedule has.
4. `allGiven`: every schedule weekly food has at least one give.

- Uses the **current** schedule's `weeklyFoods` (the list the family is giving now), matching by key `morning-weekly-<name>`.
- `allGiven` is `false` when `weeklyFoods` is empty (the section is not rendered in that case anyway).

Callers overlay the live/draft checks for the target day onto its row before calling (Today: `doseState.checkedFoods`; DayEditor: its `draft`).

### Data flow

- **Today tab (`app/daily/page.tsx`)**: the load effect already fetches `existingDays` for `cycleStartDate..yesterday`. Keep that full list in new state `cycleDays` (not just the 10-day `pastDays` slice, because a stretched week can exceed 10 days). If that fetch failed (`existingFetchFailed`), `cycleDays` is `null` → weekly section shows a neutral "Couldn't load this week" state, never a false unchecked header.
- **DailyView** computes the window for the viewed day: Today → rows + a synthetic/overlaid today row with `week = treatmentAnchor.week` and live `checkedFoods`; Past → that row's `week`; Upcoming → section shown collapsed and disabled with no status.
- **DayEditor** fetches `fetchDoseLogDaysInRange(addDays(date, -60), addDays(date, 60))` on open, overlays `draft` onto the entry's row, and computes status for `entry.week`. Fetch failure → same neutral error state, checkboxes still editable for that day.

### UI

New component `components/WeeklyFoodsSection.tsx`, rendered at the bottom of the Morning section (after maintenance foods, before morning meds) in both MorningSection and DayEditor:

- Rendered only if `schedule.weeklyFoods.length > 0`.
- Collapsed by default (local `useState`, not persisted). Header: title plus a count badge "N of M this week" with no checkbox shape, so it does not read as tappable. When all are given the badge shows a done state; it is never interactive.
- The done tint must differ from the default row by luminance as well as hue (Project Owner is protan colorblind). The "Given Sun" text tag stays the primary signal.
- Rows: standalone weekly foods use `FoodItem` (`isWeekly`), weekly groups use `FoodGroupRow`. Each row's checkbox = given today (`checkedFoods[key]`). A food given on another day in the window gets a done tint plus a "Given Sun, Tue" tag (weekday short names of `givenDates`, excluding the target day).
- Disabled on Upcoming and on read-only Past views in the Today tab, matching existing behavior.
- Repeat-give confirmation (rule 5): a bottom sheet following the app's only existing confirmation pattern, the History delete sheet at `app/history/page.tsx:208` (fixed full-screen dim overlay, white sheet anchored to the bottom with rounded top corners, safe-area bottom padding, two full-width buttons side by side). There is no `window.confirm` anywhere in the app, so it is not used. Extracted as `components/ui/ConfirmSheet.tsx`; History is not refactored to use it.
  - Text: "Already given Sun, Tue. Record another?" Buttons: Record (primary) and Cancel.
  - Accessibility: `role="alertdialog"`, `aria-modal="true"`, `aria-labelledby` on the message. Focus moves to Cancel on open, Tab cycles between the two buttons, Escape and a tap on the dimmed backdrop both cancel, and focus returns to the tapped checkbox on close. Buttons are at least 44px tall.
  - Rendered through a portal to `document.body` above everything, including DayEditor's full-screen layer (`z-[70]`), so it sits at `z-[80]`.
- The prompt logic is pure and lives in `lib/schedule.ts` (`weeklyFoodCheckAction`, `weeklyGroupCheckKeys`), so both callers share one rule and it is unit-tested. `WeeklyFoodsSection` applies it, so the Today tab and DayEditor behave the same without separate wiring.

### Changes to existing code

- `buildMorningItems`: the main maintenance list no longer emits weekly foods or weekly groups. Remove the `showWeekly`/Day-7 parameter.
- `MorningSection`: drop `showWeekly = currentDay === 7`; render `WeeklyFoodsSection`.
- `DayEditor`: drop `entry.day === 7` gating for rows and items; render `WeeklyFoodsSection`. Weekly keys excluded from any status/`is_skipped` computation.
- `classifyDoseLogDay`: remove the Day-7 weekly keys from `maintenanceKeys` (rule 8).
- Copy: `app/edit-foods/page.tsx` "Weekly foods (Day 7)" → "Weekly foods". BRIEF.md Execution Note "Shown in the morning section on Day 7 only" updated. Parser prompt (`app/api/parse-schedule/route.ts`) unchanged.

## Edge cases

- **Mixed daily/weekly groups:** not supported, out of scope.
- **Weekly food removed from schedule mid-week:** ignored (current schedule list drives status). Added mid-week: starts with zero gives.
- **New cycle reset:** `cycleStartDate` boundary excludes prior-cycle rows.
- **Group bulk-check** fires multiple synchronous `onCheck`s. This is already handled by existing per-key RPC and ref-based credit.
- **Cross-category credit** for weekly keys: unchanged.
- **Record, then uncheck, then check again on the same day:** each new check with a give on another day prompts again.
- **Week rows failed to load:** checks write without a prompt (rule 5.4).

## Testing

- Unit (vitest, `lib/schedule.test.ts`): `getWeekWindow`: single week, week boundary both directions, frozen/stretched week >10 days, calendar gaps, prior-cycle exclusion, missing target row. `getWeeklyFoodStatus`: split across days, uncheck with another give remaining, uncheck sole give, empty list, removed/added foods. `classifyDoseLogDay`: Day 7 weekly keys no longer affect status. `buildMorningItems`: no weekly foods or weekly groups in the main list. Repeat-give prompt logic (`weeklyFoodCheckAction`, `weeklyGroupCheckKeys`): first give (no prompt), second give (prompt with the weekday list), uncheck (no prompt), group with some members given (records only the others), group with none given (records all), group with all given elsewhere (no-op), group with some checked today and nothing left to record (removes today's gives). Trailing-edit Save: after a DayEditor save recomputes week/day position from full dose history (`recomputeFoodProgressFromHistory`), gives remain in the correct week window.
- QA permutations: repeat-give prompt appears and Cancel writes nothing; Record adds the give and the tag lists both days; same in DayEditor; group check records only ungiven members with no prompt; give all on one day; split across 3 days; uncheck on later day with/without earlier give; group check/uncheck; DayEditor past-day edit in same week; trailing-edit Save then re-check week window; week rollover at Day 1; frozen-position week; fetch failure state; Upcoming/Past read-only.
