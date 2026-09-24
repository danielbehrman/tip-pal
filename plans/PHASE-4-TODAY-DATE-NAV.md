# Today Tab Date-Keyed Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the pre-launch bug where the Today tab shows a skipped day as fully checked, by making the Today tab's past-day navigation step through calendar dates and read each day's `dose_log` row by `dose_date` — the same identity History and DayEditor already use.

**Architecture:** Root cause (Architect investigation 2026-09-24, confirmed against production data read-only): `DailyView` resolved a past day's checkmarks via `dayRecords.get("week-day")` (position-keyed), while its date label and DayEditor used a *calendar date* projected from the position offset. A skipped day doesn't advance treatment position, so two calendar days share one `week-day` key and the map keeps only one of them (usually the later, fully-checked day). Fix: the Today tab keeps a local `viewOffset` (calendar days from today: `0` = today, `-1..-10` = past days, `+1` = upcoming preview). A new pure helper `resolveDayView` turns that offset into exactly one of three views; past views are looked up by `dose_date` from a date-keyed map. Navigation no longer mutates `doseState` at all. The position-keyed `dayRecords` / `completedPositions` plumbing (and their fetchers) is deleted.

**Tech Stack:** Next.js (App Router, client components), TypeScript, Vitest (`npm test`), Supabase.

## Global Constraints

- App name is "Tip Pal". No personal names in code or copy.
- No scope beyond this ticket. Do not change `dose_log` writes, nightly finalization, `recomputeFoodProgressFromHistory`, DayEditor, or History.
- Back-navigation bound stays: at most 10 calendar days back (`offset >= -10`) and never before `cycle_start_date`.
- Forward arrow: from today, one step to an "Upcoming" preview of the next treatment position (anchor + 1), with no date and nothing checked. No further forward.
- All dates are local `YYYY-MM-DD` strings via `todayDateString()` / `addDays()` from `lib/schedule.ts` — never `toISOString()` slicing.
- Past-day "Skipped" status must use `classifyDoseLogDay(...) === "treatment-missed"` so the Today tab and History always agree.
- UI change: requires Project Owner sign-off regardless of QA status.

---

## File Structure

- Modify `lib/schedule.ts` — add `DayView` type, `resolveDayView()`, `dayNavBounds()` (pure, testable).
- Modify `lib/schedule.test.ts` — tests for both, including the production regression.
- Modify `components/DailyView.tsx` — date-offset navigation driven by `resolveDayView`; drop `completedPositions`/`dayRecords` props, add `pastDays` prop.
- Modify `app/daily/page.tsx` — build `pastDays: Map<string, DoseLogDay>` from the already-fetched finalization range; remove position-keyed plumbing.
- Modify `lib/supabase.ts` — delete dead `fetchCompletedPositions`, `fetchDayRecords`.
- Modify `lib/types.ts` — delete dead `DayRecord`.

---

### Task 1: Pure day-view resolver

**Files:**
- Modify: `lib/schedule.ts` (append after `classifyDoseLogDay`)
- Test: `lib/schedule.test.ts`

**Interfaces:**
- Consumes: `addDays`, `positionIndexOf`, `positionFromIndex`, `classifyDoseLogDay`, `DayStatus` (all already in `lib/schedule.ts`); `DoseLogDay`, `ParsedSchedule` from `lib/types.ts`.
- Produces:
  ```ts
  export const MAX_BACK_DAYS = 10
  export type DayView =
    | { kind: "today"; date: string; week: number; day: number }
    | { kind: "past"; date: string; entry: DoseLogDay | null; status: DayStatus | null }
    | { kind: "upcoming"; week: number; day: number }
  export function resolveDayView(
    offset: number,
    today: string,
    anchor: { week: number; day: number },
    pastDays: Map<string, DoseLogDay>,
    fallbackSchedule: ParsedSchedule
  ): DayView
  export function dayNavBounds(
    offset: number,
    today: string,
    cycleStartDate: string
  ): { leftDisabled: boolean; rightDisabled: boolean }
  ```

- [ ] **Step 1: Write the failing tests** — append to `lib/schedule.test.ts` (add `resolveDayView, dayNavBounds` to the existing `./schedule` import):

```ts
describe("resolveDayView", () => {
  const sched: ParsedSchedule = {
    visitNumber: "1", appointmentDate: "2026-10-01", followUpWeeks: 4,
    maintenanceFoods: [{ name: "Chestnut", dose: 1, unit: "g", capped: false, prepNote: "" }],
    weeklyFoods: [],
    treatmentFoods: [{ name: "Peanut", weeks: [{ week: 1, dose: 1, unit: "g", isFinal: true }] }],
    recommendedFoods: [], medications: [],
  } as unknown as ParsedSchedule

  function row(doseDate: string, week: number, day: number, checked: Record<string, boolean>): DoseLogDay {
    return {
      id: doseDate, week, day, completedAt: doseDate + "T12:00:00.000Z", doseDate,
      rampFinalized: true, checkedFoods: checked, scheduleSnapshot: null,
      morningSkipped: false, eveningSkipped: false,
    }
  }

  // Regression — mirrors real production rows (Tester account, 2026-09-18..21):
  // 09-19 (skipped, nothing checked) and 09-21 (today) share position 1-2.
  const pastDays = new Map([
    ["2026-09-18", row("2026-09-18", 1, 1, { "morning-Chestnut": true, "evening-Peanut": true })],
    ["2026-09-19", row("2026-09-19", 1, 2, {})],
    ["2026-09-20", row("2026-09-20", 1, 3, { "morning-Chestnut": true })],
  ])
  const today = "2026-09-21"
  const anchor = { week: 1, day: 2 }

  it("offset 0 is today at the treatment anchor", () => {
    expect(resolveDayView(0, today, anchor, pastDays, sched))
      .toEqual({ kind: "today", date: "2026-09-21", week: 1, day: 2 })
  })

  it("a past offset resolves by calendar date, not position", () => {
    const v = resolveDayView(-2, today, anchor, pastDays, sched)
    expect(v.kind).toBe("past")
    if (v.kind !== "past") return
    expect(v.date).toBe("2026-09-19")
    expect(v.entry?.checkedFoods).toEqual({})
    expect(v.status).toBe("treatment-missed")
  })

  it("the day before a skipped day shows its own checks", () => {
    const v = resolveDayView(-3, today, anchor, pastDays, sched)
    if (v.kind !== "past") throw new Error("expected past")
    expect(v.date).toBe("2026-09-18")
    expect(v.entry?.checkedFoods["evening-Peanut"]).toBe(true)
    expect(v.status).not.toBe("treatment-missed")
  })

  it("a past date with no row returns a null entry and null status", () => {
    const v = resolveDayView(-5, today, anchor, pastDays, sched)
    expect(v).toEqual({ kind: "past", date: "2026-09-16", entry: null, status: null })
  })

  it("offset +1 is the upcoming preview at anchor + 1, including week rollover", () => {
    expect(resolveDayView(1, today, anchor, pastDays, sched)).toEqual({ kind: "upcoming", week: 1, day: 3 })
    expect(resolveDayView(1, today, { week: 2, day: 7 }, pastDays, sched)).toEqual({ kind: "upcoming", week: 3, day: 1 })
  })
})

describe("dayNavBounds", () => {
  it("allows back to 10 days, then disables", () => {
    expect(dayNavBounds(-9, "2026-09-24", "2026-01-01").leftDisabled).toBe(false)
    expect(dayNavBounds(-10, "2026-09-24", "2026-01-01").leftDisabled).toBe(true)
  })

  it("never goes before cycle_start_date", () => {
    expect(dayNavBounds(0, "2026-09-24", "2026-09-24").leftDisabled).toBe(true)
    expect(dayNavBounds(0, "2026-09-24", "2026-09-23").leftDisabled).toBe(false)
    expect(dayNavBounds(-1, "2026-09-24", "2026-09-23").leftDisabled).toBe(true)
  })

  it("forward is allowed up to the single upcoming preview", () => {
    expect(dayNavBounds(-3, "2026-09-24", "2026-09-01").rightDisabled).toBe(false)
    expect(dayNavBounds(0, "2026-09-24", "2026-09-01").rightDisabled).toBe(false)
    expect(dayNavBounds(1, "2026-09-24", "2026-09-01").rightDisabled).toBe(true)
  })

  it("the upcoming preview can always go back to today", () => {
    expect(dayNavBounds(1, "2026-09-24", "2026-09-24").leftDisabled).toBe(false)
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- -t "resolveDayView|dayNavBounds"`
Expected: FAIL — `resolveDayView is not a function` / not exported.

- [ ] **Step 3: Implement** — append to `lib/schedule.ts` after `classifyDoseLogDay`:

```ts
/** How far back the Today tab can step, in calendar days. */
export const MAX_BACK_DAYS = 10

export type DayView =
  | { kind: "today"; date: string; week: number; day: number }
  | { kind: "past"; date: string; entry: DoseLogDay | null; status: DayStatus | null }
  | { kind: "upcoming"; week: number; day: number }

/**
 * Resolves the Today tab's navigator offset (calendar days from today) to
 * exactly one view. Past days are looked up by dose_date — never by
 * (week, day): a skipped day doesn't advance treatment position, so two
 * calendar days can share one position, and a position-keyed lookup
 * silently shows the wrong day's checks.
 */
export function resolveDayView(
  offset: number,
  today: string,
  anchor: { week: number; day: number },
  pastDays: Map<string, DoseLogDay>,
  fallbackSchedule: ParsedSchedule
): DayView {
  if (offset > 0) {
    return { kind: "upcoming", ...positionFromIndex(positionIndexOf(anchor.week, anchor.day) + 1) }
  }
  if (offset === 0) {
    return { kind: "today", date: today, week: anchor.week, day: anchor.day }
  }
  const date = addDays(today, offset)
  const entry = pastDays.get(date) ?? null
  return { kind: "past", date, entry, status: entry ? classifyDoseLogDay(entry, fallbackSchedule) : null }
}

export function dayNavBounds(
  offset: number,
  today: string,
  cycleStartDate: string
): { leftDisabled: boolean; rightDisabled: boolean } {
  const prev = offset - 1
  const leftDisabled = offset <= 0 && (prev < -MAX_BACK_DAYS || addDays(today, prev) < cycleStartDate)
  return { leftDisabled, rightDisabled: offset >= 1 }
}
```

Note on `dayNavBounds(-10, ...)`: `prev = -11 < -10`, so left is disabled at the 10-day limit — the same bound the old code enforced with `targetDate < tenDaysAgo`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests pass (previous 74 + 9 new).

- [ ] **Step 5: Commit**

```bash
git add lib/schedule.ts lib/schedule.test.ts
git commit -m "feat(schedule): date-keyed day-view resolver for Today tab navigation"
```

---

### Task 2: Wire date-keyed navigation into the Today tab and delete position-keyed plumbing

**Files:**
- Modify: `components/DailyView.tsx`
- Modify: `app/daily/page.tsx`
- Modify: `lib/supabase.ts` (delete `fetchCompletedPositions`, `fetchDayRecords`; drop `DayRecord` from the import)
- Modify: `lib/types.ts` (delete `DayRecord`)

**Interfaces:**
- Consumes (Task 1): `resolveDayView`, `dayNavBounds`, `MAX_BACK_DAYS`, `DayView`.
- Produces: `DailyView` prop `pastDays: Map<string, DoseLogDay>` (replaces `completedPositions` and `dayRecords`).

- [ ] **Step 1: `app/daily/page.tsx` — replace position-keyed state with a date-keyed map**

1. Remove `fetchCompletedPositions` and `fetchDayRecords` from the `@/lib/supabase` import, and `DayRecord` from the `@/lib/types` import. Add `MAX_BACK_DAYS` to the `@/lib/schedule` import.
2. Replace the two state lines
   ```ts
   const [completedPositions, setCompletedPositions] = useState<Set<string>>(new Set())
   const [dayRecords, setDayRecords] = useState<Map<string, DayRecord>>(new Map())
   ```
   with
   ```ts
   // Past days the Today tab can step back to, keyed by dose_date (never by
   // week/day — two calendar days can share a position after a skipped day).
   const [pastDays, setPastDays] = useState<Map<string, DoseLogDay>>(new Map())
   ```
3. In the `Promise.all`, delete the `fetchCompletedPositions()` and `fetchDayRecords()` entries and remove `positions, records,` from the destructuring tuple so the remaining names line up:
   ```ts
   const [ds, apptDate, name, groups, vNum, rawProgress, photoUrl, rawRamp, flies, todayLog] = await Promise.all([
     fetchDoseState(),
     fetchAppointmentDate().catch(() => null),
     fetchFamilyName().catch(() => null),
     fetchFoodGroups().catch(() => []),
     fetchVisitNumber().catch(() => null),
     fetchFoodProgress().catch(() => new Map<string, FoodProgress>()),
     fetchChildPhotoUrl().catch(() => null),
     fetchReactionRamp().catch(() => null),
     fetchFliesToAppointments().catch(() => false),
     fetchDoseLogDaysInRange(todayDateString(), todayDateString()).catch(() => []),
   ])
   ```
4. Replace
   ```ts
   let finalDayRecords = records
   let finalCompletedPositions = positions
   ```
   with
   ```ts
   let finalPastDays = new Map<string, DoseLogDay>()
   ```
5. Replace the whole `nextDayRecords` / `nextCompletedPositions` block (the `const nextDayRecords = new Map(finalDayRecords)` through `finalCompletedPositions = nextCompletedPositions` lines) with:
   ```ts
   // existingDays already covers cycle_start_date..yesterday (plus the rows
   // the ensure loop just created, with empty checks) — reuse it rather than
   // refetching. Only the trailing MAX_BACK_DAYS are reachable from Today.
   const earliestReachable = addDays(todayDateString(), -MAX_BACK_DAYS)
   for (const entry of existingDays) {
     if (entry.doseDate >= earliestReachable) finalPastDays.set(entry.doseDate, entry)
   }
   ```
6. In the setters after the load, replace
   ```ts
   setCompletedPositions(finalCompletedPositions)
   setDayRecords(finalDayRecords)
   ```
   with
   ```ts
   setPastDays(finalPastDays)
   ```
7. In the `<DailyView ... />` JSX, replace
   ```tsx
   completedPositions={completedPositions}
   dayRecords={dayRecords}
   ```
   with
   ```tsx
   pastDays={pastDays}
   ```

- [ ] **Step 2: `components/DailyView.tsx` — props and imports**

1. Imports: drop `DayRecord` from the `@/lib/types` import; add `resolveDayView, dayNavBounds` to the `@/lib/schedule` import. `DoseLogDay` is already imported.
2. In `DailyViewProps`, replace `completedPositions: Set<string>` and `dayRecords: Map<string, DayRecord>` with `pastDays: Map<string, DoseLogDay>`. Make the same change in the destructured parameter list.
3. Add state next to the other `useState` calls:
   ```ts
   // Calendar days from today: 0 = today, negative = past, +1 = upcoming preview.
   const [viewOffset, setViewOffset] = useState(0)
   ```

- [ ] **Step 3: `components/DailyView.tsx` — replace the position-derived view block**

Replace everything from `const viewSeq = (currentWeek - 1) * 7 + currentDay` through `const isToday = viewSeq === anchorSeq && !isSkipped`, and from `const tenDaysAgo = ...` through the end of `function handleNavigate(...) { ... }` (inclusive), with:

```ts
  const today = todayDateString()
  const view = resolveDayView(viewOffset, today, treatmentAnchor, pastDays, schedule)
  const { leftDisabled, rightDisabled } = dayNavBounds(viewOffset, today, cycleStartDate)
  const isFutureDay = view.kind === "upcoming"
  const isCurrentTreatmentDay = view.kind === "today"
  const isPastDay = view.kind === "past"
  const isSkipped = view.kind === "past" && view.status === "treatment-missed"

  // What the body renders. Today is live, editable state; a past day is a
  // read-only snapshot of that date's dose_log row, shown against the
  // schedule and treatment week it was actually dosed under (same as
  // DayEditor/History); the upcoming preview is the next position, unchecked.
  const pastEntry = view.kind === "past" ? view.entry : null
  const viewSchedule = pastEntry?.scheduleSnapshot ?? schedule
  const viewWeek = view.kind === "past" ? (pastEntry?.week ?? currentWeek) : view.week
  const viewDay = view.kind === "past" ? (pastEntry?.day ?? currentDay) : view.day
  const viewChecked = view.kind === "today" ? checkedFoods : (pastEntry?.checkedFoods ?? {})
  // Per-food progress and ramp overrides describe *today's* doses — for any
  // other day, fall back to the plain schedule dose for that day's week.
  const viewFoodProgress = view.kind === "today" ? foodProgress : new Map<string, FoodProgress>()
  const viewTreatmentOverrides = view.kind === "today" ? treatmentRampOverrides : new Map<string, RampDoseOverride>()
  const viewMaintenanceOverrides = view.kind === "today" ? maintenanceRampOverrides : new Map<string, RampDoseOverride>()

  function handleNavigate(delta: number) {
    if (delta < 0 && leftDisabled) return
    if (delta > 0 && rightDisabled) return
    setEditorError(null)
    setViewOffset(o => o + delta)
  }
```

Keep the existing `const { currentWeek, currentDay, checkedFoods, cycleStartDate } = doseState` line — all four are still used above. After this step, remove any imports `tsc`/lint reports as unused (likely `addDays`, `formatDateOnly`).

- [ ] **Step 4: `components/DailyView.tsx` — navigator label and editor**

Replace the centre button (the `<button type="button" className="text-center" ...>` element, through its closing `</button>`) with:

```tsx
        <button
          type="button"
          className="text-center"
          disabled={!isPastDay || editorLoading}
          onClick={async () => {
            if (view.kind !== "past") return
            setEditorError(null)
            setEditorLoading(true)
            try {
              // Same dose_date the body is showing — label, checks and editor
              // all resolve the same row.
              const [day] = await fetchDoseLogDaysInRange(view.date, view.date)
              if (day) setEditingEntry(day)
              else setEditorError("Couldn't load that day — please try again")
            } catch {
              setEditorError("Couldn't load that day — please try again")
            } finally {
              setEditorLoading(false)
            }
          }}
        >
          <p className="font-medium" style={{ fontSize: 13, color: "var(--color-text-primary)" }}>
            {view.kind === "upcoming"
              ? "Upcoming"
              : formatDateLabel(new Date(view.date + "T00:00:00"))}
          </p>
          {view.kind === "today" && (
            <p style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Today</p>
          )}
          {view.kind === "upcoming" && (
            <p style={{ fontSize: 11, color: "var(--color-text-secondary)" }}>Week {view.week} · Day {view.day}</p>
          )}
          {isPastDay && (
            <p style={{ fontSize: 10, color: "var(--color-primary-mid)" }}>
              {editorLoading ? "Loading…" : isSkipped ? "Skipped · Tap to edit" : "Tap to edit"}
            </p>
          )}
          {editorError && <p style={{ fontSize: 10, color: "#dc2626" }}>{editorError}</p>}
        </button>
```

- [ ] **Step 5: `components/DailyView.tsx` — body**

1. In the body, a past date with no row (only possible if the ensure step failed on load) shows a notice instead of empty checklists. Replace the `<>` … `</>` fragment containing `<MorningSection .../>` and `<EveningSection .../>` with:

```tsx
          view.kind === "past" && !pastEntry ? (
            <div className="px-4 py-3 rounded-xl" style={{ background: "var(--color-bg-secondary)" }}>
              <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
                No record for this day yet — reopen the app to load it.
              </p>
            </div>
          ) : (
            <>
              <MorningSection
                schedule={viewSchedule}
                currentDay={viewDay}
                checkedFoods={viewChecked}
                onCheck={handleCheck}
                isFutureDay={isFutureDay}
                isPastDay={isPastDay}
                foodGroups={foodGroups}
                maintenanceRampOverrides={viewMaintenanceOverrides}
              />
              <EveningSection
                schedule={viewSchedule}
                currentWeek={viewWeek}
                checkedFoods={viewChecked}
                onCheck={handleCheck}
                isFutureDay={isFutureDay}
                isPastDay={isPastDay}
                isCurrentTreatmentDay={isCurrentTreatmentDay}
                isSkipped={isSkipped}
                foodProgress={viewFoodProgress}
                treatmentRampOverrides={viewTreatmentOverrides}
              />
            </>
          )
```

   (This sits in the `: ( ... )` else-branch of the existing `isAppointmentDay && isCurrentTreatmentDay ? ... : ...` ternary — adjust the surrounding parentheses so it is a nested ternary expression.)

2. `handleCheck` is unchanged — it only fires from enabled checkboxes, which exist only on `view.kind === "today"`.

- [ ] **Step 6: `lib/supabase.ts` and `lib/types.ts` — delete dead code**

1. Delete `fetchCompletedPositions` and `fetchDayRecords` from `lib/supabase.ts`, and remove `DayRecord` from its `./types` import.
2. Delete `export interface DayRecord { ... }` from `lib/types.ts`.
3. Verify zero references remain:

Run: `grep -rn "DayRecord\b\|dayRecords\|completedPositions\|fetchDayRecords\|fetchCompletedPositions" app components lib`
Expected: no output.

- [ ] **Step 7: Verify build**

Run: `npx tsc --noEmit -p . && npm test && npm run build`
Expected: tsc clean, all tests pass, build clean.

- [ ] **Step 8: Commit**

```bash
git add app/daily/page.tsx components/DailyView.tsx lib/supabase.ts lib/types.ts
git commit -m "fix(daily): navigate Today tab by calendar date, not treatment position"
```

---

## QA scenarios (for the QA gate — every variant, not just the happy path)

Run against a local build with Vitest scenarios from Task 1, plus a manual browser pass on `npm run dev` (logged in as the test account):

1. Today: label shows today's date + "Today", checkboxes editable, check/uncheck persists (reload keeps it).
2. Back one day: label is yesterday's date, checks match History's cell for that date, checkboxes locked, "Tap to edit" opens DayEditor for that same date.
3. Skipped day (no treatment foods checked): label shows its real date and "Skipped · Tap to edit"; body shows only what was actually checked (not the next day's checks).
4. Two days sharing a treatment position (skipped day + following day): each shows its own checks.
5. Back to the 10-day limit: left arrow disables at 10 days back; also disables at `cycle_start_date` if that's sooner.
6. Forward from today: "Upcoming" + "Week X · Day Y" for anchor + 1, evening shows "You haven't reached this treatment day yet", morning unchecked and locked; forward arrow disabled there; back arrow returns to today.
7. Navigating away from today and back: today's in-progress checks are still shown (navigation no longer touches `doseState`).
8. Appointment-day card still shows only on today.
9. Gap banner still shows only on today.
10. Week-7 day: weekly foods appear in the morning section when viewing a past day whose row is day 7.

## Known gaps (recorded, not in scope)

- Gap-fill rows written by nightly finalization get a *calendar-derived* `week/day` (`positionFromIndex(dayIndex - skipCount)`), while live taps record the real treatment anchor. After a skipped day these disagree (e.g. Tester account 2026-09-20 row = week 1 day 3, ahead of the real position). This plan no longer uses row `week/day` for lookup, but it is still used to pick the week's doses for display (here, DayEditor, History). Carry forward as a separate ticket.
