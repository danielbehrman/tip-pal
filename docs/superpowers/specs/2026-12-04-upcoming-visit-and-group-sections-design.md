# Upcoming visit number and group sections (Bugs A and B, found on build 5)

Status: spec for Project Owner review, 2026-12-04. Not built.

## Bug A: visit number

### Diagnosis
- Today header (`components/DailyView.tsx:273`) shows `Visit {families.visit_number} · Week W, Day D`. Nothing says whether that is the visit just held or the next one. The appointment-day banner (`DailyView.tsx:456`, "Today is Visit N.") treats the same value as the upcoming visit.
- The Re-parse / New Cycle review card "Visit transition" (`components/NewCycleFlow.tsx:353-363`) shows `{old} → {new}`. Old is the stored schedule's `visitNumber`, new is the fresh parse's. Either side shows "—" when absent. No current or upcoming wording.
- On confirm, `archiveAndStartNewCycle` writes `families.visit_number = parsedSchedule.visitNumber ?? null` (`NewCycleFlow.tsx:128`, `lib/supabase.ts:523`). This overwrites a hand-entered value, and blanks it when the parse found none.
- The parser prompt (`app/api/parse-schedule/route.ts:61, 98`) asks for "the visit number as stated in the document" ("Visit 8" becomes "8"). It does not mention "Next visit". Notes written at Visit 11 most likely yield "11", not 12. Not verified against the real notes: the PDF is not in this session's scratchpad.
- Settings already has a free-text "Visit number" field (`app/settings/page.tsx:514-523`), saved by the Save button. It sits below the treatment position stepper, not next to "Next appointment" (line 408), and has no upcoming wording.
- No "previous cycle plus one" logic exists.

### Requirement (Project Owner, 2026-12-04)
- The visit number is a field the user can edit in Settings, next to the appointment date.
- Default order: the number from the parsed notes if present; otherwise the previous cycle's number plus one; if there is no previous cycle, blank for the user to enter.
- The field accepts text (Tolerance Visit N, Remission Visit N, Annual Remission Visits). Plus-one is a suggestion only for numeric values.
- The label must say it shows the upcoming visit.

### Design
- `families.visit_number` means the upcoming visit. No new column, no migration.
- The parser gains `nextVisitNumber`, taken only from an explicit next-visit line such as "Next visit: (Visit #12)". The existing `visitNumber` (the visit the notes came from) stays in `parsed_data` but is no longer written to `families.visit_number`.
- `resolveUpcomingVisit(fromNotes, previous)` in `lib/visitNumber.ts` returns `{ value, source }`. The rule is the same for Re-parse and New Cycle, since both reset the cycle (DA1 as changed 2026-12-05):
  - "notes": an explicit next-visit line is present. "Next visit: (Visit #12)", "Visit 12" and "12" give "12", and text names are kept as written.
  - "suggested": the stored number plus one, for numbers only ("11" or "Visit 11" gives 12).
  - "none": blank.
  - Keeping the stored number applies only to the future non-resetting "Update from visit notes" flow.
- The review card shows "Upcoming visit" with the value and its source. Today's header reads "Next: Visit 12 · Week 1, Day 1". In Settings, "Upcoming visit" moves directly under "Next appointment".

## Bug B: groups across sections

### Diagnosis
- Groups are stored in `families.food_groups` as `{ id, name, foodNames[], sortOrder }`, separate from `schedules.parsed_data`, and matched to foods by exact name. The only writer is Settings → Food groups (`components/GroupsManager.tsx` via `saveFoodGroups`). Re-parse and New Cycle never read or write `food_groups`.
- Today builds the daily list with `buildMorningItems(maintenanceFoods, groups)` and the weekly list with `buildWeeklyItems(weeklyFoods, groups)` (`lib/morningItems.ts`). Each list emits a group at its first member's position, with only the members present in that list. The code comment assumes a group is all daily or all weekly, but nothing enforces that.
- Jammy: Re-parse put some of its members in `weeklyFoods` (3 / Week) and left the rest in `maintenanceFoods`. Both lists contain members, so the same group is emitted twice, each time with part of its members. Settings lists `families.food_groups`, so Jammy shows there once.
- `GroupsManager` offers daily and weekly foods in one list and does not block a mixed group, so a user can also create a split group by hand.
- Past days: dose_log checks and schedule snapshots are unaffected. Past-day screens (Today back arrow, DayEditor, History) build group rows from the current `families.food_groups`, not from a snapshot. Display only.

### Requirement (Project Owner, 2026-12-04)
- On Re-parse and on New Cycle, keep a group only if every member is still present and all members are in the same section. Otherwise delete the group by default and flag it on the parse review screen: "group X was removed because its foods are now in different sections; recreate it if you want it".
- A group whose members span daily and weekly must never render in two sections.
- Past days are unaffected (dose_log rows use their own schedule snapshots).

### Design
- `pruneGroups(groups, schedule)` in `lib/groups.ts` returns `{ kept, removed: { group, reason: "split" | "missing" }[] }`. Membership uses exact names (decision DB1).
- Render rule (decision DB2): a list emits a group only when every one of the group's members is in that list. Otherwise each member present renders as a normal row. A split group or a stale member therefore never renders as a group in either section.
- Review screen: a "Groups" card lists each removed group with its message. Confirm writes the kept groups in the same `families` update that archives the cycle.
- Settings → Food groups (decision DB5): once a group has a daily food, weekly foods are disabled with a "weekly" hint, and the reverse.

## Not touched
`dose_state`, `treatment_food_progress`, `families.reaction_ramp` and `dose_log` get no new writes. The fix writes only `families.food_groups` and `families.visit_number`, and both writes already happen in the same `families` update. The existing Re-parse / New Cycle confirm already resets dose_state, the ramp and treatment progress. That reset is unchanged by this fix and is tracked as the half-reset carry-forward.
