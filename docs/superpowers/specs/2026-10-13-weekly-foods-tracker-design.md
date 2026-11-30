# Weekly Maintenance Foods Tracker: Design

Date: 2026-10-13

Status: Approved design (Project Owner, 2026-10-13). Revised 2026-10-17 (repeat-give confirmation). Revised 2026-11-19 (Slice 1: per-food weekly targets, from the 11/16 plan of care; Project Owner decisions of 2026-11-19). Product decisions come from the BRIEF.md entry "Weekly Maintenance Foods tracker".

## Problem

1. Weekly foods only showed on cycle Day 7. Families give them on any day, or spread them over several days. (Fixed by Tasks 1 to 10.)
2. The 11/16 plan of care adds a "3 / Week" section (Pumpkin Seed, Chestnut, Hazelnut). The app has no way to say a food is due more than once a week. The current parser would put those foods in Recommended foods or Weekly with no target.

## Scope

Slice 1 covers maintenance foods only: track, never block. Treatment-food cadence is a future phase (see BRIEF.md).

## Product rules

1. Every day's Morning section shows a collapsed, expandable "Weekly maintenance foods" row.
2. Every food in the weekly section has a weekly target: how many days per cycle week it should be given. The default is 1.
3. A food's count is the number of days in the current week window with a give. The food has met its target when count is at least target.
4. The header shows a read-only badge, "N of M done": N foods have met their target, M foods have a target. It shows done when N equals M and M is above 0. The badge is never a control.
5. Rows:
   1. Target 1 keeps the current look: a "Given Sun" tag and a done tint once the food has met its target.
   2. Target above 1 adds a counter, "2 of 3 this week", plus the "Given Sun, Tue" tag. The done tint appears at target.
   3. A food with no target (ad hoc, rule 13) shows the tag and "2 this week". It has no tint and no behind marker, and is not counted in M.
   4. A behind marker appears on the Today tab when slack is below 0 (rule 6). It is an icon plus a text label, "Behind: 2 more needed, 1 day left", and differs from the row by brightness, never by color alone. There is no pop-up in this slice.
6. Slack is the number of days still available in the week minus the gives still needed.
   1. Gives still needed: target minus count, never below 0.
   2. Days still available: 7 minus the viewed day's treatment day number, plus 1 if the viewed day has no give for that food yet.
   3. Slack below 0 means the target can no longer be met this week, even with a give every remaining day.
   4. A frozen position (rule 9) does not use up slack, because the treatment day number does not move.
7. Repeat-give confirmation. Tapping to add a give opens "Already given Sun, Tue. Record another?" only when the food's count on other days is at least its target. The weekday names are that food's gives on other days in the week window. Record writes a give for today. Cancel leaves the box unchecked and writes nothing.
   1. Below target, a tap records silently. For a target 3 food, the second and third gives do not prompt; the fourth does.
   2. Unchecking never prompts.
   3. A food with no target never prompts.
   4. If the week's rows failed to load ("Couldn't load this week"), the check writes without a prompt.
   5. The Today tab and DayEditor behave the same.
8. Unchecking removes only that day's give.
9. The week resets on treatment Day 1 (cycle week, not calendar week). If position freezes (reaction ramp, skipped days), the week stretches until the next Day 1. This is accepted.
10. Weekly-section foods never affect displayed day status (History, Today), position or buffer. The stored `is_skipped` column is not read by the app (see the BRIEF.md bug entry on `upsert_checked_food`).
11. Past days in the week are editable in DayEditor, and those edits count toward the week.
12. Food groups are all weekly or all daily; none mix. Tapping a weekly group's checkbox:
    1. Members below target and not checked today get a give for today, silently. Members with no target count as below target.
    2. If there are none, and any member is checked today, today's gives are removed for every member, silently.
    3. Otherwise (every member has met its target on other days and none is checked today), the tap opens the same confirmation as a single food. The message lists the weekdays any member was given on other days, sorted, without duplicates. Record writes a give for today for every member. Cancel writes nothing.
    4. Tapping a member inside an expanded group behaves like a single food (rule 7).
13. Cadence from the plan of care.
    1. The parser keeps each weekly-section food's section header as written, for example "Weekly" or "3 / Week".
    2. App code, not the AI model, turns the header into a cadence:
       1. "Weekly", "Once a week", "1x / week" mean a target of 1.
       2. "N / Week", "N x/week", "N times a week", "N per week" (N from 1 to 7) mean a target of N.
       3. "Up to N / week" and similar are stored as a maximum. "Days 1, 4" and similar are stored as cycle days. Both are treated as ad hoc (no target) in this slice.
       4. Any other header, or a missing one, is stored as ad hoc and flagged for review.
    3. A food from a section that is not daily, not treatment, not a recommended range (for example "3-5x/week") and not a medication goes into the weekly section with its header. It is never dropped and never folded into Daily.
    4. Consequence comes from the food's category. Weekly-section foods are maintenance, so they are track only. Treatment cadence is not built.
14. Edit Foods shows each weekly food's target as a "Times per week" field. Blank means ad hoc. A flagged food shows "Check this food: the notes said '<header>'" with a "Looks right" button. Changing the target or tapping "Looks right" clears the flag.
15. The reaction-ramp day counter ignores weekly-section keys (`morning-weekly-*`). Every other key still counts.

## Non-goals

1. "Given" is yes or no per food per day. Dose amounts are not tracked.
2. Treatment-food cadence, buffer cost for an open week, the missed-dose pop-up, and Recommended foods as minimum and maximum are a future phase.

## Architecture (no migration)

### Storage

1. A give is the key `morning-weekly-<food name>` set to `true` in that day's `dose_log.checked_foods`, written by `upsert_checked_food` (Today) or `updateDoseLogCheckedFoods` (DayEditor).
2. Cadence lives on the food inside `schedules.parsed_data` (JSON), so there is no schema change. New optional fields on `WeeklyFood`:
   1. `cadence`: one of min per week (count), max per week (count), cycle days (day list), or ad hoc. Missing means min per week, count 1, so stored schedules keep working.
   2. `cadenceText`: the section header as written.
   3. `cadenceNeedsReview`: true when the header was not recognized.

### Week window: `getWeekWindow` (unchanged)

1. Only rows on the same side of `cycleStartDate` as the target date count, sorted by `doseDate`.
2. An auto-filled gap row with no weekly gives is skipped over, not treated as a boundary. The target row is always kept. An auto-filled row with gives keeps its stored `week` (accepted gap, plan Architect decision 1).
3. The window is the longest run of consecutive rows containing the target position where every row has `week === targetWeek`. Calendar gaps are ignored.
4. A missing target row is anchored where its date would sort.
5. The walk goes backward and forward.

### Per-food status: `getWeeklyFoodCadence`

Pure function in `lib/schedule.ts`: `getWeeklyFoodCadence(windowRows, food, targetDate, targetDay)` returns `{ count, target, met, slack }`.

1. A day counts as a give for a food if any of its food keys for that name is true: `morning-weekly-<name>`, `morning-<name>` or `evening-<name>`. Medication keys never count. A day counts once, however many keys it has.
2. `target` is the min-per-week count, or null for any other cadence.
3. `met` is true when target is set and count is at least target.
4. `slack` follows rule 6, or is null when target is null.

### Weekly status: `getWeeklyFoodStatus`

`getWeeklyFoodStatus(windowRows, weeklyFoods, targetDate, targetDay)` returns:

1. `givenDates`: each food mapped to its ascending give dates, using the same key lookup.
2. `perFood`: each food mapped to its `{ count, target, met, slack }`.
3. `givenCount`: foods that have met their target.
4. `total`: foods with a target.
5. `allGiven`: total above 0 and every targeted food met.

Callers overlay the target day's live or draft checks first. Today uses `treatmentAnchor.day` as the target day. Past days and DayEditor use the row's `day`.

### Data flow (unchanged)

1. Today tab: `cycleDays` holds the full fetched cycle, or `null` if the fetch failed.
2. DailyView builds the window for the viewed day. Today overlays a row with `treatmentAnchor.week` and the live checks. Upcoming is collapsed and disabled.
3. DayEditor fetches ±60 days, overlays its draft, and builds the window for `entry.week`.

### UI

1. `components/WeeklyFoodsSection.tsx` sits at the bottom of the Morning section in MorningSection and DayEditor, collapsed by default, shown only when the schedule has weekly foods.
2. The header badge reads "N of M done" (rule 4).
3. Rows follow rule 5. The done tint differs by brightness, not only color (Project Owner is protan colorblind). The text tag stays the main signal.
4. The behind marker shows only on the Today tab, not on past days or in DayEditor, because slack only means something for days still ahead.
5. The confirmation is `components/ui/ConfirmSheet.tsx`, which copies the History delete sheet (`app/history/page.tsx:208`).
   1. It is announced to screen readers as an alert dialog labelled by its message.
   2. Focus moves to Cancel, Tab cycles between the two buttons, and Escape or a background tap cancels. Focus returns to the checkbox.
   3. Buttons are at least 44px tall.
   4. It renders through a portal at `z-[80]`.
   5. For a group it holds every member's key.
6. The prompt rules are pure functions in `lib/schedule.ts` (`weeklyFoodCheckAction`, `weeklyGroupCheckKeys`), applied inside `WeeklyFoodsSection`, so the Today tab and DayEditor share them.
7. The parse review screens (`ScheduleReview`, `NewCycleReview`) show each weekly food's cadence as read-only text, for example "3 / week", and mark flagged foods.

### Parser (`app/api/parse-schedule/route.ts`)

1. The prompt asks for `cadenceText` on every weekly food and sends any non-daily, non-treatment, non-range, non-medication section to `weeklyFoods`.
2. The medication example list no longer names specific drugs, so example names cannot leak into the output.
3. After parsing, the route runs `applyCadence` (pure, `lib/cadence.ts`) to set `cadence` and `cadenceNeedsReview` from `cadenceText`.

### Reaction-ramp gate

`app/daily/page.tsx:240` calls a pure `countsTowardRampDay(checkedFoods)` in `lib/schedule.ts`. It is true when any checked key does not start with `morning-weekly-`.

## Edge cases

1. Mixed daily and weekly groups are not supported.
2. A weekly food removed mid-week: its gives are ignored. A food added mid-week starts at 0.
3. A new cycle starts every count at 0.
4. A food moved between sections across visits keeps its gives, through the name-based lookup.
5. A group check fires several saves at once. The per-key RPC handles that.
6. Record, uncheck, check again on the same day: prompts again if still at target.
7. Week rows failed to load: no prompt, no badge, no behind marker.
8. Every weekly food is ad hoc: the header shows "No weekly targets" instead of a count.

## Testing

Unit tests:
1. `getWeekWindow` and the earlier weekly-status cases (unchanged).
2. `parseCadenceText`: Weekly, Once a week, 3 / Week, 3/week, 3x/week, 3 times a week, 2 per week, Up to 2 / week, Days 1, 4, Every other day, 3-5x/week, an empty header, 8 / week.
3. `getWeeklyFoodCadence`: target 1 and target 3, a count from each key prefix, a medication key ignored, two keys on one day counted once, slack on day 1, day 5 and day 7, with and without a give on the viewed day, ad hoc.
4. Prompt rules: target 1 first and second give, target 3 second, third and fourth give, uncheck, ad hoc, failed load, and groups: some below target, none below target with some checked today, all at target (confirmation with weekday union), Record writes all, Cancel writes nothing.
5. `countsTowardRampDay`: a weekly-only day is false, maintenance-only is true, med-only is true, treatment is true, empty is false.
6. Hard rules: maintenance, weekly and med keys never advance or block position and never change buffer. A 3 / week food that is behind, with every treatment food given, still advances.

QA permutations (on device, test family only):
1. Target 3 food: 1 of 3, 2 of 3, 3 of 3 with no prompt; a fourth tap prompts.
2. Behind marker appears when slack is below 0 and reads clearly in grayscale.
3. Header "N of M done".
4. Group at target: confirmation lists the weekday union; Record writes all; Cancel writes nothing.
5. Target 1 food: earlier QA items 17 to 20 still pass.
6. Parse the 11/16 notes on the test family: 3 / Week foods at target 3, six weeklies at target 1, seven dailies, both treatment tables, Symbicort.
7. A test note with an unrecognized header shows the flag on Edit Foods; editing the target clears it.
8. Today tab date navigation (fix/today-date-nav) on a skipped day.

## Moving maintenance foods between sections (added 2026-11-30, BRIEF criteria 23 to 26)

Requirement (Project Owner):
1. Any maintenance food (daily, weekly, recommended) can be moved between maintenance sections through two paths, and both must exist:
   a. Visit re-parse: the notes decide the section, with no manual edit by the user.
   b. Manual move on Edit Foods: choose a food, choose Daily, Weekly (with times per week) or Recommended.
2. Moves never reset the cycle, the week, position, buffer or logged gives. Gives stay counted by food name.
3. Treatment foods are out of scope for moves.
4. Re-parse versus hand edits: the notes win on parsed fields, and the user sees a diff before saving. Hand-set targets that would change are listed in that diff.

Current state (2026-11-30): the Settings "Re-parse schedule" entry is the New Cycle flow and resets the cycle, so it does not meet item 2. Edit Foods has no move. Past days are classified from each dose_log row's schedule snapshot, so a move does not change them; the day of the move is judged by its pre-move snapshot. Recommended gives are stored in `dose_state.recommended_food_counts`, separate from dose_log keys. Design for both paths is pending Architect decisions (see plans/PHASE-4-WEEKLY-FOODS.md, Slice 2).
