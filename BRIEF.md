# Shipyard — Project Brief

## Project
Tip Pal — a daily dosing assistant for families in food allergy tolerance induction programs.

## Current Status
Phase: Phase 4 — Build 6 Beta. Build 7 uploaded to TestFlight, archived from 4ffb978. Main and the annotated tag build-7 pushed at 4ffb978 on 2026-12-15; Vercel production deploy complete and /, /login, /reset-password, /email-confirmed and /privacy return 200. Tasks 65 to 70 built and passed all checks (716 tests, typecheck, production build, build:native): 65 first-run fixes, 66 unsaved changes prompt, 67 tippal URL scheme and Open Tip Pal, 68 Open Tip Pal styling by device, 69 Settings Save in the header, 70 confirm password on sign-up. Build 6 (c4825d6, tag build-6) and Tasks 56 to 64 as recorded earlier. Task 71 (medications times per day, edit and delete; Settings Save fields tracked by the prompt) built on local main after build 7, not pushed. Build 8 prepared locally (2026-12-15), not pushed, not tagged: Tasks 71 and 72 on top of build 7; CURRENT_PROJECT_VERSION 7 to 8, MARKETING_VERSION stays 1.0; 831 tests, typecheck, production build and build:native pass; secret scan of origin/main..HEAD clean; iOS changes since build 7: the build number only.
Mode: Active Build
Last Updated: 2026-12-15
Blocker: Open: password reset end to end (web and iPhone), Task 64 sheet on a no-consent account, deletion email, all to be tested in TestFlight build 7.
Setup: Confirmed done by Dan on 2026-12-14: Supabase redirect URLs (/reset-password, /email-confirmed, /**), minimum password length 8, Confirm email on, Resend domain verified with SMTP working, Vercel variables saved, support@behrman.dev forwarding working.
UI sign-off: Dan reviewed the app in the browser on 2026-12-14 and reported everything working except password reset and test account sign-in, which were still untested. Task 64 (consent sheet at first parse) was not reviewed before release; Dan chose to test it in TestFlight build 6. Tasks 28, 29, 31, 33 to 35, 39 to 44, 49, 50: covered by the 2026-12-14 browser review, not individually re-confirmed. Tasks 65 to 70 await Dan's UI sign-off in the TestFlight app (build 7).
Known limitations: several visits in one pasted note can set the wrong visit and doses (users review and edit); the date picker does not open on iPhone Safari on the web; medications can be set to once a day (morning or evening) or twice a day, and a plan with three a day shows as both sessions.
Next Action: Dan archives and uploads build 8 in Xcode from the version bump commit; Project Owner UI sign-off for Tasks 71 and 72 in TestFlight build 8, and the exact steps if the Settings Save changes prompt still does not appear; then push main and tag build-8 on the archived commit (on the Project Owner's go). Dan and Jenna continue TestFlight testing; then external beta setup (Test Information, demo account with no recorded AI answer, review notes with a fake clinic note, external group, Beta App Review).
## Product Goal
Publish on Apple App Store and Google Play. Open source the repo for self-hosting. Optional donation model via milestone email — no subscription, no paywall. Differentiate from Tolerance Tracker 2 on: AI-powered schedule parsing, open source, and free.

---

## Stack
| Layer | Decision | Status |
|---|---|---|
| Frontend | Next.js | ✅ Confirmed |
| Storage | Supabase (Postgres) | ✅ Confirmed |
| Auth | Supabase Auth (email/password) | ✅ Confirmed |
| Hosting | Vercel | ✅ Confirmed |
| Schedule Parsing | Anthropic Claude API (server-side Next.js API route) | ✅ Confirmed |
| Mobile Wrapper | Capacitor (static export) | ✅ Locked — see plans/PHASE-3.md |
| Open Source License | AGPL v3 | ✅ Confirmed |

---

## Test Accounts

| Environment | Email | Notes |
|---|---|---|
| Production | daniel.behrman+test1@gmail.com | General prod testing |

---

## Security Constraints
> RLS and shared state are implemented in Phase 2. Remaining items are Phase 3 gates.

**Data isolation — implemented in Phase 2:**
- RLS enabled on all Supabase tables — confirmed in Phase 2 (F7 family-scoped via RLS, dose_log RLS policies deployed)
- All app data tables use family UUID as the only identifier — no patient names or PII in food/dose tables
- Email addresses live only in Supabase Auth, never in app data tables

**Parser PII handling — Phase 3 requirement:**
- Raw plan of care text must never be persisted — discarded server-side immediately after the Claude API call
- Flow: client sends raw text → Next.js API route → Claude API → structured JSON returned → raw text discarded → JSON saved to Supabase
- JSON schema contains no PII fields — food names and doses only
- Claude API prompt must explicitly instruct the model to extract only food/medication fields and ignore all patient and provider information
- Server-side preprocessing pass strips obvious PII (names, phone numbers, dates of birth, email addresses) from raw text before it reaches the Claude API

**HIPAA:** Not applicable. Consumer app, not a covered entity. Good security practices above are sufficient.

**Privacy policy must state:** food/dose schedule stored linked to account email; no other personal information collected or stored; data not sold; account deletion removes all associated data; Supabase named as data processor.

---

## Terminology
- **Food cycle:** the period between clinic visits. Use this term in all user-facing copy.
- **Visit number:** increments at each clinic visit (Visit 1 → Visit 20 → Tolerance Visit 1 → Tolerance Visit 2 → Remission Visit 1 → Annual Remission Visits)
- **CAPPED:** exact dose — no more, no less. Always visually labeled.
- **Micro:** microdose — first introduction of a food
- **Denatured:** boiled milk (3-minute full boil). Distinct from uncooked dairy — not interchangeable.
- **Scenario kit:** pre-dosed emergency medications for allergic reaction scenarios 1, 2, and 3
- **SLIT:** sublingual immunotherapy — parsed from plan of care, categorised as medication (not food)

---

## JSON Schema (Claude API Output — v2)
Target schema for Phase 3 parser update. Adds `recommendedFoods` and `medications` to Phase 1/2 schema.

```json
{
  "visitNumber": "9",
  "appointmentDate": "YYYY-MM-DD",
  "followUpWeeks": 8,
  "maintenanceFoods": [
    { "name": "", "dose": 0, "unit": "", "capped": false, "prepNote": "" }
  ],
  "weeklyFoods": [
    { "name": "", "dose": 0, "unit": "", "prepNote": "" }
  ],
  "treatmentFoods": [
    {
      "name": "",
      "weeks": [{ "week": 1, "dose": 0, "unit": "", "isFinal": false }]
    }
  ],
  "recommendedFoods": [
    { "name": "", "dose": 0, "unit": "", "frequencyPerWeek": "3-5" }
  ],
  "medications": [
    { "name": "", "dose": "", "unit": "", "frequency": "" }
  ]
}
```

**Schema notes:**
- `isFinal: true` marks the final week of a treatment food — "continue this dose until next visit"
- `capped: true` requires the CAPPED label — no more, no less than this dose
- `prepNote` captures instructions like "crushed," "chopped," "reconstituted"
- `recommendedFoods` are not daily — target frequency is 3–5x/week
- `medications` are daily medications (e.g. Zyrtec, Flovent) and SLIT — not food, not scenario kit
- SLIT must be parsed into the `medications` array, not any food array
- Scenario kit medications managed separately in the Expiry Tracker, not parsed here

---

## Assumptions
- ✅ Anthropic API key available as server-side env var — confirmed working in Phase 1
- ✅ Supabase project and credentials provisioned — confirmed complete
- ✅ Capacitor with Next.js static export — locked 2026-05-30. See plans/PHASE-3.md.
- ✅ Resolved 2026-06-20: queried production Supabase directly — exactly 1 `is_skipped: true` row exists, `session: 'morning'` (legacy Skip Session, informational only), dated 2026-05-30. Confirmed safe: F0.1's position calculation never derives from `dose_log` at all (it's `dose_state.cycle_start_date`/`skip_count`-based), so this row has zero interaction with the new logic. F0.1's own Skip Day writes a distinguishable shape (`session: 'day', is_skipped: true`), confirmed via final whole-branch review to not leak into F6 (Trailing Edit) or F7 (Dose History), both of which already filter `is_skipped` rows out.

---

## Carry Forward
| Item | Severity | Source Phase | Priority |
|---|---|---|---|
| localStorage persistence unreliable | High | Phase 1 | ✅ Resolved — Supabase migration in Phase 2 F1 |
| Schema missing recommendedFoods and medications | Medium | Phase 1/2 | ✅ Resolved — Phase 3 F3 |
| Settings: appointment date not persisting | High | Phase 2 | ✅ Resolved — fixed in commit 2234b29 |
| Re-parse overwrites dose history | High | Phase 2 | ✅ Not a bug — dose_log untouched by re-parse, confirmed 2026-06-01 |
| Buffer calculation wrong | Medium | Phase 2 | ✅ Resolved — fixed in commit 2234b29 |
| Re-parse / New Cycle half-reset: `handleConfirm` (`components/NewCycleFlow.tsx:121-148`) runs `archiveAndStartNewCycle` (schedule replaced; dose_state W1D1, cycle start today, skip count 0, ramp and Recommended counts cleared, `lib/supabase.ts:484-557`) and `clearFoodProgress` (all treatment_food_progress rows deleted) before the Starting positions step. Positions are written only by "Confirm starting positions" (`handleConfirmPositions`, lines 154-176). The exit control on that step goes straight to success (`exitTarget`, line 204), as does closing the app or a failed `seedFoodProgress`: the family is left at Week 1 Day 1 with no treatment progress rows. | High | Phase 4, found 2026-11-30 | Open — diagnosis only, no fix scheduled. Workaround: always finish with "Confirm starting positions". |
| Re-parse / New Cycle review screen (inline in `components/NewCycleFlow.tsx:336-440`) lists daily and weekly foods together as "Maintenance foods" with only New / Kept / Removed, no section, no target and no cadence flag, and does not list Recommended foods or medications. `components/NewCycleReview.tsx`, which shows `cadenceLabel` and the flag (Slice 1 Task 15), is not rendered anywhere. Targets can be checked only after saving, on Edit Foods. | Medium | Phase 4, found 2026-11-30 | Open — diagnosis only. Covered by Slice 2 Task 21 diff. |
| Bug A (build 5): visit number. Today's header (`components/DailyView.tsx:273`) shows `Visit {families.visit_number}` with no word saying whether it is the visit just held or the next one; the appointment-day banner (line 456, "Today is Visit N.") treats it as upcoming. The Re-parse review card "Visit transition" (`components/NewCycleFlow.tsx:353-363`) shows `{old} → {new}` (old from the stored schedule, new from the fresh parse, "—" if absent) with no current or upcoming label. Confirm writes `families.visit_number = parsedSchedule.visitNumber ?? null` (`NewCycleFlow.tsx:128`, `lib/supabase.ts:523`), overwriting a hand-entered value and blanking it when the parse finds none. The parser prompt (`app/api/parse-schedule/route.ts:61, 98`) asks for "the visit number as stated in the document" and never mentions "Next visit", so notes written at Visit 11 yield 11, not 12 (not verified against the real notes). Settings already has a free-text Visit number field (`app/settings/page.tsx:514-523`), but it is not next to Next appointment (line 408) and has no upcoming wording. No previous-plus-one logic exists. | Medium | Phase 4, found on build 5 2026-12-04 | Open — diagnosis only. Spec and plan drafted (Slice 2a, Tasks 24, 25, 27, 28). Workaround: set the number in Settings → Visit number. |
| Bug B (build 5): groups split across sections. Groups live in `families.food_groups` (`{ id, name, foodNames[], sortOrder }`, exact-name match), separate from `schedules.parsed_data`; only Settings → Food groups (`components/GroupsManager.tsx`, `saveFoodGroups`) writes them, and Re-parse / New Cycle never read or write them. Today builds daily rows with `buildMorningItems(maintenanceFoods, groups)` and weekly rows with `buildWeeklyItems(weeklyFoods, groups)` (`lib/morningItems.ts`); each emits a group at its first member with only the members in that list. After Re-parse put some Jammy members in 3 / Week and left others daily, both lists emit Jammy, each with part of its members; Settings lists the single stored group. The "groups are all daily or all weekly" constraint is assumed in code comments but enforced nowhere: `GroupsManager` also lets a user build a mixed group. Past-day screens (Today back arrow, DayEditor, History) group rows using the current `food_groups`, not a snapshot (display only; checks and snapshots unaffected). | Medium | Phase 4, found on build 5 2026-12-04 | Open — diagnosis only. Spec and plan drafted (Slice 2a, Tasks 26 to 29). Workaround: Settings → Food groups, edit Jammy to untick the members in the other section, or Delete it (both save immediately) and recreate it from one section only. |
| iOS build 4 crashed on launch on iOS 27 (TestFlight, 2026-12-04): `EXC_BREAKPOINT` in `_UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption` ("UIScene life cycle is required"). Root cause: the app was built with the iOS 27 SDK (Xcode 27.2) but still used the app-delegate-only lifecycle (`UIMainStoryboardFile`, no `UIApplicationSceneManifest`); the iOS 27 SDK makes UIScene adoption mandatory, while iOS 26 only logged a warning, so simulators on 26.x did not reproduce it. | High | Phase 4, found 2026-12-04 | ✅ Resolved in build 5 (c141c13): `UIApplicationSceneManifest` added to `Info.plist` (single scene, `$(PRODUCT_MODULE_NAME).SceneDelegate`, storyboard Main), `UIMainStoryboardFile` removed, `SceneDelegate` added in `AppDelegate.swift` forwarding URL opens and user activities to Capacitor; deployment target raised to iOS 15.0 for the app and Pods (Xcode 27.2 minimum). Verified on iOS 27.2 and 26.5 simulators and on Project Owner's iPhone via TestFlight 2026-12-04. |
| Known limitation (accepted 2026-12-05, DB4): past days draw groups from the current groups, so deleting or changing a group changes how old days display; checks and status are unchanged. | Low | Phase 4, Slice 2a | Accepted — no group snapshots. |
| Zoom on edit: the screen zooms when an input is focused for editing. Requirement (Project Owner, 2026-12-05): locked zoom on every screen. No earlier entry for this bug existed in BRIEF.md; logged here 2026-12-05. Current viewport (`app/layout.tsx:20`) sets no maximum scale. | Medium | Dogfooding, 2026-12-05 | Open — diagnosis not yet done. Requirement locked: zoom stays locked on every screen. The Font size setting backlog entry depends on it. |
| Privacy (found 2026-12-05, read-only check of production): `families` and `dose_log` have anon SELECT policies with `USING (true)`, so anyone with the public app key can read every family and dose log without signing in; a signed-in user can change `profiles.family_id`; the avatars bucket is public; `/api/parse-schedule` and `/api/upload-photo` need no sign-in, and upload writes any `familyId` with the service role. | High | Build 6 Beta | Database part closed: migration `20261205_privacy_hardening.sql` applied to production by the Project Owner on 2026-12-06 and verified read-only (anon read policies gone). Route sign-in checks (Task 37) live only after the push and web deploy. |
| `dose_log` has no DELETE policy, so History bulk delete removes nothing (found 2026-12-05 during the privacy check). | Medium | Build 6 Beta | Build 6 Beta fix round, bug 5. Diagnosis (2026-12-06, read-only on production): `dose_log` has INSERT, SELECT and UPDATE policies scoped to the user's family and a DELETE grant for `authenticated`, but no DELETE policy, so RLS filters every row out of `deleteDoseLogDays` / `deleteAllDoseLogDays` (`lib/supabase.ts:442-459`) and the call returns success having deleted nothing. Fix written and tested in PGlite 2026-12-06 (Task 47, `20261206_dose_log_delete_policy.sql`); applied and verified 2026-12-06; do not apply again. Rollback: `drop policy if exists auth_delete_dose_log on public.dose_log;` |
| Build 6 Beta fix round, bug 1: the plan filter sends the "Current Medications" history table. Diagnosis (2026-12-06, real-layout export): the header "Current Medications" matches the keep word `medications` (`lib/planFilter.ts` KEEP_HEADER), so the whole prescription history (antibiotics, creams, eye drops, nebuliser, steroids) is kept; inside it, all-caps sig lines that end in "DAILY" (for example "APPLY TOPICALLY TO THE AFFECTED AREA TWICE DAILY") are read as new keep headers, and "Medications Administered" is kept the same way. Required: only the plan's own medications are sent. | High (privacy) | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Tasks 45-46, a8795c6): prescription-history headers are drop headers and keep words count only near the start of a header. Not pushed. |
| Build 6 Beta fix round, bug 2: the appointment date in the export's Reminders table ("Appointments / <appointment name> / on or around 07/31/2026") is dropped. Diagnosis: that line sits outside any kept section and does not match NEXT_VISIT, so it never reaches the parse and `appointmentDate` stays empty. Required: it reaches the parse and fills the appointment date. | Medium | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Tasks 45-46): sent as "Next appointment: on or around <date>" (earliest only); real parse fills appointmentDate. Not pushed. |
| Build 6 Beta fix round, bug 3: "Special Considerations" content is sent. Diagnosis: "Special Considerations" is neither a known header nor all caps nor colon-ended, so it is not seen as a header and its lines ride along in the preceding "Medications" keep section; "Pulmonary Follow-Up" is also matched by NEXT_VISIT (`follow-up` anywhere in a line) and kept on its own. Required: not sent. | High (privacy) | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Tasks 45-46): Special Considerations, Considerations and Precautions are drop headers; "Follow up" counts only at the start of a line. Not pushed. |
| Build 6 Beta fix round, bug 4: "Recommended Foods (3-5x) times a week: food, food" with the list on the same line is not recognised as a section. Diagnosis: `classifyHeader` rejects any line over 8 words or containing a dose, so a header with its list on the same line is never a header; the line is sent only because it happens to sit inside the preceding keep section. Required: recognised on its own. | Medium | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Tasks 45-46): a keep header before a colon starts its section. Not pushed. |
| Build 6 Beta fix round, bug 6: sign-up has no 18-or-older confirmation, while the privacy policy says the app is for adults 18 and over (`app/login/page.tsx` sign-up form). | Medium | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Task 49): required unticked "I am 18 or older" checkbox; Create account disabled until ticked, with the reason in words; recorded as `adult_confirmed` in sign-up metadata. Not enforced on the server (would block build 5 sign-ups). Needs UI sign-off. |
| Build 6 Beta fix round, bug 7: the privacy policy says "delete your account and all its data", but in a shared family Delete Account removes only your own sign-in (`app/api/delete-account/route.ts`, decision 18). The privacy text does not say so; the Delete Account sheet does, in different words. | Medium | Build 6 Beta, 2026-12-06 | Fixed on local main 2026-12-06 (Task 50): privacy draft, in-app policy and Delete Account sheet say only your own sign-in is removed in a shared family. Needs UI sign-off. |
| Build 6 Beta fix round, bug 8: `public.handle_new_user()` (security definer, returns trigger) has EXECUTE granted to PUBLIC, `anon` and `authenticated` (default function grant; read-only check on production 2026-12-06), so it is exposed through the API. Postgres refuses to run a trigger function outside a trigger, so it is not callable in practice, but it should not be exposed. Fix: revoke EXECUTE in a new migration. Same default grant also on `rls_auto_enable` (security definer event trigger), `increment_skip_count`, `upsert_checked_food` and `ensure_dose_log_day` (invoker functions, RLS still applies): logged, not in this round. | Low | Build 6 Beta, 2026-12-06 | Migration written and tested in PGlite 2026-12-06 (Task 48, `20261206_revoke_handle_new_user.sql`, 15/15 with bug 5); applied and verified 2026-12-06; do not apply again. Rollback: `grant execute on function public.handle_new_user() to public, anon, authenticated;` |
| Build 6 Beta fix round, bug 9 (Project Owner, 2026-12-07): after a Re-parse / New Cycle, the medications disappeared. Diagnosis: `components/NewCycleFlow.tsx` `handleConfirm` passes the new parse to `archiveAndStartNewCycle`, which replaces `schedules.parsed_data` whole, medications included. When the parse returns no medications (or different ones), the current list is silently replaced; the review screen does not list medications, so nothing warns. Required: medications never change by default; on a new cycle, ask about each difference (dose, frequency, missing, new) and keep the current list unless the user opts in. | High | Build 6 Beta, 2026-12-07 | Fixed on local main 2026-12-07 (Task 53): `lib/medications.ts` compares the lists; the review screen shows a Medications card with an opt-in choice per difference; Confirm saves the resolved list. Needs UI sign-off. The family's stored medications were not read or changed; any that are missing can be added by hand in Edit foods (local main), or by re-parsing with this build. Not pushed. |
| AI consent at the first parse (Project Owner, 2026-12-14): the optional AI consent was asked at sign-up (and on Today for people with no answer); it should be asked the first time someone parses. | Medium (consent flow) | Build 6 Beta, 2026-12-14 | Task 64 on local main (see plans/BUILD-6-BETA.md, decisions 50-52): sign-up no longer asks; PlanParser asks when the paste screen opens; the server refuses a parse without a stored yes before reading the body. Same storage and version, so existing yes answers are not asked again. No schema change. Needs UI sign-off. Not pushed. |
| TestFlight build 6 first-run fixes (Project Owner, 2026-12-15): paste instruction, buffer days and "Add date" on the onboarding confirmation, "Weekly foods" renamed "Non-daily foods". | Medium (first run) | TestFlight build 6, 2026-12-15 | Task 65 on local main (see plans/BUILD-6-BETA.md). Needs UI sign-off. Not pushed. |
| Known limitation (recorded 2026-12-15, Task 65D): starting visit, week and day when a pasted note lists several visits. On first run (setup, then onboarding) nothing from the note sets the position: the visit starts at Launch and every treatment food at Week 1, Day 1, and the person sets them on the position step; the parsed appointment date is not carried into onboarding either. On Re-parse and New Cycle the upcoming visit is the note's explicit next-visit line, otherwise the stored number plus one, otherwise blank; every treatment food again starts at Week 1, Day 1 on the position step. The AI prompt takes "visitNumber" as written and "nextVisitNumber" only from an explicit next-visit line, and has no rule for choosing among several visits, so with several visits in one note the visit it reports and the dose weeks it builds can come from any of them. | Low | TestFlight build 6, 2026-12-15 | Accepted, no logic or prompt change: users can edit the starting position, and the Task 65A instruction (paste the whole Plan of Care section through the next visit) reduces the problem. |
| Known limitation (recorded 2026-12-15, Task 65E): on iPhone Safari (web) the appointment date field cannot open a date picker; it works in the app. | Low | TestFlight build 6, 2026-12-15 | Accepted, no fix now. |
| Unsaved changes prompt (Project Owner, 2026-12-15): leaving Settings, Edit Foods or an edited Reaction Ramp with unsaved edits lost them silently. | Medium (data loss) | TestFlight build 6, 2026-12-15 | Task 66 on local main (see plans/BUILD-6-BETA.md): "Save changes?" with Save, Discard, Keep editing on in-app links, the bottom nav and back buttons; web tab close and reload warn. Not caught: browser or swipe back on the web, backgrounding or closing the app. Needs UI sign-off. Not pushed. |
| Known limitation (recorded 2026-12-15, Task 66.5): at 390 by 844 the Settings Save button is below the visible area (after Child, Program, Notifications on the web, and Legal); the Reaction Ramp "Save changes" sits at the end of its review step. Edit Foods has Save in the header. | Low | TestFlight build 6, 2026-12-15 | Settings: resolved by Task 69 (Save in the header, 2026-12-15). Reaction Ramp: open, layout not changed. |
| Open the app after email confirmation and password reset (Project Owner, 2026-12-15): after confirming or resetting in Safari, there was no way back into the app. | Medium (first run) | TestFlight build 6, 2026-12-15 | Task 67 on local main (see plans/BUILD-6-BETA.md): "tippal" URL scheme in Info.plist; "Open Tip Pal" (tippal://signin, no query string, hash or token) on /email-confirmed (confirmed state; tried once automatically on iPhone and iPad) and on the /reset-password success screen (button only). **Release order: the scheme only works in builds that include it (not build 6). Push the web change together with the build that has the scheme, not before.** Needs UI sign-off. Not pushed. |
| Open Tip Pal button styling (Project Owner, 2026-12-15): on iPhone and iPad "Open Tip Pal" is primary and "Go to sign in" grey; elsewhere "Open Tip Pal" is hidden and "Go to sign in" stays blue. | Low (UI) | Build 7, 2026-12-15 | Task 68 on local main (see plans/BUILD-6-BETA.md). Needs UI sign-off. Not pushed. |
| Settings Save always visible (Project Owner, 2026-12-15): Save moved from the bottom of Settings into the header, as on Edit Foods. | Low (UI) | Build 7, 2026-12-15 | Task 69 on local main (see plans/BUILD-6-BETA.md). Needs UI sign-off. Not pushed. |
| Confirm password on sign-up (Project Owner, 2026-12-15): sign-up had a single password field. | Low (sign-up) | Build 7, 2026-12-15 | Task 70 on local main (see plans/BUILD-6-BETA.md): "Confirm password" under the password field; checks in order 18 or older, length, match, then Supabase; mismatch shows "Passwords do not match." (the shared reset-page message, now this shorter text on both pages). Build number stays 7. Needs UI sign-off. Not pushed. |
| Medications and the Settings prompt (Project Owner, 2026-12-15, TestFlight build 7): "2 times per day" showed as once a day; medications could not be changed or deleted in Settings; no Save changes prompt on Settings after an edit and a bottom nav tap. Root cause of the first: `getMedicationSessions` (`lib/schedule.ts`) read only "twice", "bid", "2x" and "2 times" as two a day, and no screen showed the stored frequency. | Medium | Build 7, 2026-12-15 | Task 71 on local main (see plans/BUILD-6-BETA.md): A fixed "Times per day" choice (1 morning, 1 evening, 2) and wider reading of parsed wordings; B the Save fields listed in `lib/settingsFields.ts`, all tracked (the audit found no untracked field; the missing prompt was not reproduced from code and needs the exact steps on the phone); C edit every medication field and delete with confirmation on Settings and Edit Foods, stored by Save, dose history untouched. No schema change, parse logic unchanged. Needs UI sign-off. Not pushed. |
| Note when a medication checked today is changed (Project Owner, 2026-12-15, optional): check marks are keyed by name and session, so a rename or new times per day leaves today's checks unused. | Low | Build 8, 2026-12-15 | Task 72 on local main (see plans/BUILD-6-BETA.md): the delete confirmation and Save show "You already checked this one today. Changing its name or times per day means today's check marks no longer count, so it may look not given." only for a medication checked today and only for a delete or a name or times per day change; never for dose or unit, never blocks. Needs UI sign-off. Not pushed. |
| Password recovery and confirm links (Project Owner, 2026-12-14): a user who forgot their password had no way to set a new one. Diagnosis (report 2026-12-14): no PASSWORD_RECOVERY listener and no new-password screen; the reset link signed the browser in without changing the password; on iPhone the link opens Safari, so the app itself stayed signed out. The sign-up form did not state a password rule, and Supabase's minimum is rising from 6 to 8. | High (users locked out) | Build 6 Beta, 2026-12-14 | Tasks 56-58 on local main (see plans/BUILD-6-BETA.md): /reset-password, /email-confirmed, "At least 8 characters" on sign-up with an in-app check. No deep links. Needs UI sign-off, plus the Project Owner adding the two redirect URLs in Supabase. Not pushed. |
| Account deletion and email (Project Owner, 2026-12-08, App Store 5.1.1(v)): Delete account must be at the bottom of Settings with a confirm, wipe the family's records and send a confirmation email; every account needs its own email, verified before the app can be used. Diagnosis: Delete account with a confirm sheet already exists (D12, local main, not pushed) but sat above Legal and Save; deletion already removes every family table (read-only check 2026-12-08: profiles, schedules, dose_state, dose_log, treatment_food_progress, push_subscriptions cascade from families; parse_events and push_subscriptions from the auth user; photos removed explicitly) when the last member deletes; no email is sent (there is no email service; Supabase sends only auth emails); sign-up already requires an email per user (auth.users); the app relies on Supabase's Confirm email setting and does not itself refuse an unconfirmed session. Production: 3 users, all confirmed, all with email, 1 shared family. | High (App Store) | Build 6 Beta, 2026-12-08 | Fixed on local main 2026-12-08 (Tasks 54-55). Shared family: Project Owner chose to keep the current rule (only the leaving member's sign-in is removed). Email: Resend, best effort after deletion. Needs UI sign-off and the Project Owner's Resend, DNS, Vercel and Supabase setup. Not pushed. |
| Push notifications firing in wrong timezone | High | Phase 2 | ✅ Resolved — daily page now syncs device timezone on every load, 2026-06-01 |
| F1 iOS Simulator — confirm lazy Supabase init fix works | High | Phase 3 | ⚠️ Partially re-verified 2026-07-08 — app now launches and renders correctly in Simulator (previously errored before reaching this point). Full authenticated data-loading flow still NOT verified in Simulator (local `.env.local` had empty Supabase credentials during this test). Re-verify auth flow before App Store submission. |
| Coral-orange palette does not match app icon | Medium | Phase 3.5 | ✅ Resolved — Phase 3.6 F1, signed off 2026-07-08 |
| White gap above header on iOS | High | Phase 3.5 | ✅ Resolved — Phase 3.6 F1, confirmed on real device + Simulator 2026-07-08 |
| Bottom nav home indicator clearance insufficient | High | Phase 3.5 | ✅ Resolved — Phase 3.6 F1, confirmed by Dan 2026-07-07 |
| Three card categories not distinct enough for colorblind users | Medium | Phase 3.5 | ✅ Resolved — Phase 3.6 F1, protanopia check confirmed by Dan 2026-07-07 |
| Bottom nav shows on hidden routes (login/setup/onboarding/privacy/disclaimer) in native app only | High | Phase 3.6 F1 | ✅ Resolved — found during Capacitor Simulator re-verify 2026-07-08, fixed same day (trailing-slash pathname normalization in `BottomNav.tsx`) |
| False "yesterday wasn't completed" banner shows after manual day/week reset in Settings, even when today's foods are all checked | High | Dogfooding, 2026-07-14 | ✅ Resolved — Treatment Food Tracking Fixes bundle, implemented 2026-07-16, Dan UI sign-off (banner copy) received 2026-07-17. Root cause fixed (floor-position comparison before running the yesterday check), plus two-variant single/multi-day gap copy. Pushed to `origin/main` (`1b7e41a`). |
| Settings week/day adjuster is global-only — doesn't support per-food position, but treatment foods have tracked independently via `treatment_food_progress` since Phase 3.5 | Medium | Dogfooding, 2026-07-14 | ✅ Resolved — Treatment Food Tracking Fixes bundle, implemented 2026-07-16, Dan UI sign-off (Settings per-food screen) received 2026-07-17. Single global stepper and bulk catch-up log fully removed (Settings and onboarding), replaced with one Week/Day stepper pair per treatment food and a read-only auto-derived "Program day" summary. Pushed to `origin/main` (`1b7e41a`). |
| Complete Day was gated on 100% of treatment foods checked (should be per-food independent); day got stuck after a partial completion, blocking back-nav | High | Dogfooding, 2026-07-14 | ✅ Resolved — Treatment Food Tracking Fixes bundle, implemented 2026-07-16, Dan UI sign-off (confirm dialog copy/layout) received 2026-07-17. Gate removed entirely, replaced with a confirm-on-save dialog (names unchecked foods) and a lazy auto-rollover mechanism that finalizes only the single most recent missed day. Also amends Day navigation and Trailing Edit (Trailing Edit now advances a food's position on correction) — see Architecture Decisions above. Pushed to `origin/main` (`1b7e41a`). |
| `fetchCompletedPositions()` (forward-nav gating) is not scoped to "since the last reset" — a position completed before a Settings reset could incorrectly read as already-completed immediately after a fresh reset. Same root cause also affects `morningSkipped`/`eveningSkipped` lookups in `fetchRecentCompletedDays`/`fetchAllDoseLogDays` (match by `(week, day, session)` with no epoch/date scoping — flagged by Task 1's reviewer during the Treatment Food Tracking Fixes build, 2026-07-16, confirmed pre-existing/not introduced by that task) — could misattribute a skip from a prior epoch to the wrong day row. | Medium | Found during Architect investigation of the Treatment Food Tracking Fixes bundle, 2026-07-15; second instance found 2026-07-16 | **Confirmed real and user-facing 2026-09-24** — this is the root cause of the TestFlight skipped-day bug below. The remaining `(week, day)`-keyed lookups (`fetchCompletedPositions`, `fetchDayRecords`, the Today tab's `dayRecords` map) are removed by the Today Tab Date-Keyed Navigation ticket (`plans/PHASE-4-TODAY-DATE-NAV.md`). `fetchRecentCompletedDays`/`fetchAllDoseLogDays` no longer exist. Closes when that ticket passes QA. |
| Today tab's back-arrow (`DailyView.handleNavigate`/`handleCheck`) edits a local scratch blob (`doseState.completedDays`) that never advances position or touches `dose_log` — the working correction flow lives only at `/history/edit`, which the Daily page never linked to. Discoverability half fixed (banner now links to `/history/edit`, commit `ff653fb`); the underlying data-source split (local blob vs. real `dose_log` row) is being resolved by the in-progress History Calendar rebuild (`plans/DOGFOODING-HISTORY-CALENDAR.md`). | High | Dogfooding, 2026-09-03 | In progress — see Current Status. |
| `dose_log.completed_at` timestamps are written inconsistently: most call sites use `new Date().toISOString()` (UTC-anchored), while the lazy auto-rollover reconciliation deliberately anchors to `T12:00:00.000Z` for a specific idempotency reason. Any read path that compares a local calendar date against this UTC-anchored value inherits a mismatch for users outside UTC. **Fixed** in the two places the History Calendar feature's own whole-branch review found to be user-facing and load-bearing: `fetchDoseLogDaysInRange` (query bounds widened ±1 day + exact local-date filter in JS) and `HistoryCalendar`'s `byDate` map key (now `formatDateOnly(new Date(completedAt))`) — verified for the ordinary US-evening case (misses ~5pm–midnight PDT doses without the fix) and independently re-verified with a positive UTC offset. **Still open, higher stakes than the fixed instances**: `fetchDateHasDayRecord` and `fetchLastLoggedDate` (`lib/supabase.ts`) — used by the daily lazy-auto-rollover reconciliation itself — still bound/slice on the same UTC basis. A day completed in the evening in a negative-UTC-offset timezone could plausibly cause the next morning's rollover to see "no record" for a day that actually has one, writing a second phantom `dose_log` row. Reachability was flagged but not fully traced end-to-end during review. | Medium (High if the rollover-path instance is confirmed reachable) | Found during the History Calendar build, 2026-09-05; rollover-path instance found during the feature's own whole-branch review, same date | ✅ Closed 2026-09-24 — `fetchDateHasDayRecord`/`fetchLastLoggedDate` no longer exist in the codebase (removed with the Auto-Save/Nightly Finalization redesign, which replaced UTC-parsed `completed_at` with the `dose_date` column). Confirmed by grep during the Today Tab Date-Keyed Navigation investigation. |
| **Today tab shows a skipped day as fully checked, while History and DayEditor both show the same day correctly (accurate checks, empty for unchecked foods).** Three views of the same `dose_log` row disagreeing — Today's view is the suspect, likely reading a stale/wrong source instead of recomputing live from `dose_log`, same *class* of bug as prior `dose_state` vs `dose_log` desyncs this project has hit before. Not yet root-caused. | High — data-integrity-adjacent, user-facing, pre-launch | TestFlight dogfooding, 2026-09-19 | **Root-caused 2026-09-24 (Architect, confirmed against production data read-only).** History and DayEditor are correct (both key by `dose_date`). The Today tab looked past days up by treatment position (`dayRecords.get("week-day")`) while labelling them with a date projected from the position offset. A skipped day doesn't advance position, so two calendar days share one `week-day` key and the map shows only one (usually the later, fully-checked day). Seen in production: Tester account 09-19 and 09-21 both at W1·D2; Joshy 09-19 and 09-20 both at W3·D5. Fix in progress — see "Today Tab Date-Keyed Navigation" under Phase 4. Blocks App Store submission. |
| Nightly finalization's gap-fill rows record a *calendar-derived* `week/day` (`positionFromIndex(dayIndex - skipCount)`), while live taps record the real treatment anchor. After a skipped day these disagree (Tester account 2026-09-20 row = W1·D3, ahead of the real position). No longer used for lookup after the Today Tab Date-Keyed Navigation ticket, but still used to pick which week's doses to display for a past day (Today tab, DayEditor, History). | Medium | Found during the skipped-day investigation, 2026-09-24 | Open — separate ticket. Not a submission blocker unless it shows wrong doses in real use. |
| `dose_log.week` is not updated when DayEditor Save recomputes position, so stored week can disagree with position (affects weekly food window after past-day edits and on auto-filled days). Related to the gap-fill row bug above (gap-fill rows store a calendar-derived `week/day`). Replaces Reviewer L1 and L2; both reproduced in `lib/weeklyFoods.qa.test.ts`. | Low | Weekly foods Reviewer gate, 2026-10-15 | Open — needs Project Owner decision. |
| Weekly foods: the nightly reaction-ramp advance fires on any checked key, so a day where only a weekly food was given advances `rampDay` (Reviewer L3). `rampDay` is display and history only. | Low | Weekly foods Reviewer gate, 2026-10-15 | Decided 2026-11-19: exclude `morning-weekly-*` keys from the gate at `app/daily/page.tsx:240`; every other key keeps counting. Planned in Slice 1 (plan Task 16). |
| Weekly foods repeat-give sheet: iOS Safari does not move focus to a button when it is tapped, so when the sheet closes, focus may return to the page body instead of the tapped checkbox for touch users. Keyboard focus return works. (Reviewer L4) | Low | Weekly foods amendment Reviewer gate, 2026-11-03 | Open — check on device in QA item 21. |
| `upsert_checked_food` creates a day's row with `is_skipped = false` on the first tap of any kind and never updates it. No app code reads it. | Low | Advancement audit, 2026-11-03 | Open — diagnosis only. |
| Sign-out is not reachable from the schedule-parsing screen (and possibly other screens). | Medium | TestFlight demo-account setup, 2026-09-18 | Open — Dev fix, add sign-out access on the parsing screen (and audit other screens for the same gap). Should land before wider TestFlight/public use. |
| Sign-in with an unverified email shows a generic "wrong credentials" error instead of indicating the email needs verification. | Medium — will generate false "can't log in" support reports once public sign-ups start | TestFlight demo-account setup, 2026-09-18 | Open — Dev fix, distinguish the unverified-email case in the sign-in error path and surface a specific message. Should land before public App Store launch. |
| Login screen scrolls on load, showing blank space below the form. Should render static with no scroll. | Low — cosmetic | TestFlight dogfooding, 2026-09-19 | Open — quick Dev fix, no architecture question. Needs a repro (device/screen size, cold start vs. every load) before pickup. |

---

## Phase 1 — Demo ✅ Complete

### Feature 1: Schedule Parsing ✅ Pass
**Status:** Complete — parsing confirmed working on live Vercel deploy.

### Feature 2: Daily Dose View ✅ Pass (with known carry forward)
**Status:** Complete. UI, checkboxes, Complete Day gate, and day/week advancement all working. localStorage persistence unresolved — not blocking Phase 1 close. Moved to Phase 2.

**Changes made during build (not in original brief):**
- `terminal: true` flag added to final week entry in `treatmentFoods` JSON schema
- Default Week 1, Day 1 on first load
- Checkbox state resets on re-parse confirm, not on initiation
- Complete Day blocked if any evening foods unchecked — amber inline warning
- localStorage keys changed from index-based to name-based to prevent corruption on re-parse

---

## Phase 1 — Completion Record

| Feature | Result | Notes |
|---|---|---|
| Schedule Parsing | ✅ Pass | Parsing, review, inline edit, confirm, and re-parse all working. Deployed to Vercel. |
| Daily Dose View | ⚠️ Partial | UI complete. localStorage state does not persist across page reloads. |

**Deferred items:** localStorage persistence — High severity — P0 in Phase 2. Resolved by F1.
**Known regressions:** None.
**Decisions made during build:** API key configured in Vercel only. Checkbox keys are name-based. Complete Day blocked if any evening foods unchecked — inline error with live reactive dismissal.

---

## Phase 2 — Production ✅ Complete (2026-05-25)

### Architecture Decisions (locked 2026-05-22, updated 2026-06-06)

| Decision | Detail |
|---|---|
| Shared state | Supabase (server-authoritative). No real-time subscriptions for MVP — refresh fetches latest. Stale local state must never override server on refresh. |
| Auth | Supabase Auth, email/password. Two users (Dan + wife) for MVP. Schema supports multi-family expansion (families → users → schedules) but MVP does not build multi-family UI. |
| Push notifications | Web push only for MVP. Native push is long-term target — out of scope for Phase 2. |
| Trailing edit | **⚠️ Superseded again 2026-09-08 — see "Trailing Edit Redesign + Re-parse Redemotion" (Phase 4):** the 3-day window and per-edit-advances-position model below are both replaced (no day cap, edits apply only on Save, position recomputed from full cycle history). Kept here as historical record of the 2026-07-15 state. ~~Trailing edits CAN affect advancement — correcting a previously-unchecked treatment food within the 3-day trailing window retroactively advances that food's position from that day forward. `getGlobalPosition()` re-derives after any trailing edit, same as after a Settings per-food edit, so foods that drifted out of sync from a missed dose can resync. Morning food checkbox state is unaffected — still no impact on day completion, informational only.~~ |
| Buffer days | Buffer = days from the day after the final treatment food's final complete week Day 7 through the day before the next appointment. Excludes appointment day. If `flies_to_appointments: true` on the family record, one additional travel day (day before appointment) is subtracted from the buffer — no logging, pure math. |
| State on refresh | Server wins. Refresh always fetches latest from Supabase. No stale cookie or localStorage override. |
| Buffer anchor date | Buffer calculated against the furthest-behind treatment food's projected final week completion. Global header always shows the slowest food's position. |
| Dose log session model | One row per day (`session: 'day'`). Skip morning or skip evening creates a separate additional row. |
| Day completion rule | **⚠️ Superseded 2026-07-15 (Stable/maintenance bundle):** Complete Day is always available, no gate. On tap, if any treatment food is unchecked, a confirm dialog names the specific unchecked food(s) before saving; confirming saves exactly what's checked and each food's position advances independently. Skip Evening button removed entirely — superseded by this confirm-on-save flow. Morning skip (informational only) is unaffected. |
| Day navigation | **⚠️ Superseded 2026-07-15 (Stable/maintenance bundle):** Day advances automatically on calendar rollover (lazy — evaluated on next app load, not a background job), regardless of whether Complete Day was tapped, using whatever `checked_foods` was last saved. Only the single most recent missed day is auto-finalized this way — a longer gap of missed days does not retroactively finalize each one, to avoid fabricating multiple skip records. This is the only mechanism by which a day advances without an explicit Complete Day tap. |
| Date display | **Added F0:** Completed days show `completed_at` date from dose_log. Current incomplete day shows live today's date. |
| Treatment day advancement | **⚠️ Superseded by Phase 3 F0.1 (2026-06-20):** day position now auto-advances with calendar time by default; only explicit Skip Day freezes it. |
| Push delivery mechanism | External cron (cron-job.org) → `/api/send-reminders`. Runs every minute. |
| Branding | App displayed as "[Child Name]'s Tip Pal" — child's first name, not family name. Set during onboarding. |

---

### Phase 2 Features

#### F1: Supabase Foundation — Shared State Replacing localStorage
**Status:** ✅ Complete — deployed to production 2026-05-23

#### F2: Supabase Auth — Email/Password, Two Accounts
**Status:** ✅ Complete — deployed and verified 2026-05-24

#### F3: Appointment Date Entry and Buffer Day Display
**Status:** ✅ Complete — deployed to production 2026-05-24

#### F4: Completion-Based Week Advancement
**Status:** ✅ Complete — deployed to production 2026-05-24

#### F5: Skip Session
**Status:** ✅ Complete — deployed to production 2026-05-25
**⚠️ Evening-skip path removed from active spec 2026-07-15** (Stable/maintenance bundle) — superseded by the Day completion rule's confirm-on-save flow (see Architecture Decisions above). Morning skip (informational only) is unaffected and stays as-is.

#### F6: Trailing 3-Day Edit
**Status:** ✅ Complete — deployed to production 2026-05-25. **⚠️ Superseded 2026-09-08** by "Trailing Edit Redesign + Re-parse Redemotion" (Phase 4) — not reopened as a bug, replaced by a new ticket. See Architecture Decisions above and the Phase 4 entry for the new model.

#### F7: Full Dose History Log
**Status:** ✅ Complete — deployed to production 2026-05-25

#### F8: Web Push Notification Reminders
**Status:** ✅ Complete — deployed to production 2026-05-25

**F8 Activation Steps (required before notifications will fire):**

1. Generate VAPID keys (run once): `npx web-push generate-vapid-keys`
2. Add to Vercel environment variables: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (mailto:daniel.behrman@gmail.com), `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`
3. Set up external cron (cron-job.org): URL `https://tippal.behrman.dev/api/send-reminders`, GET, `Authorization: Bearer <CRON_SECRET>`, every minute
4. On iOS: add Tip Pal to Home Screen, then tap "Enable notifications" in Settings

#### F9: Onboarding Config Screen
**Status:** ✅ Complete — deployed to production 2026-05-25

#### F10: Settings Screen
**Status:** ✅ Complete — deployed to production 2026-05-25

---

## Phase 2 — Completion Record

| Feature | Result | Notes |
|---|---|---|
| F1: Supabase Foundation | ✅ Pass | Deployed 2026-05-23 |
| F2: Auth | ✅ Pass | Deployed 2026-05-24 |
| F3: Appointment + Buffer | ✅ Pass | Deployed 2026-05-24 |
| F4: Week Advancement | ✅ Pass | Deployed 2026-05-24 |
| F5: Skip Session | ✅ Pass | Deployed 2026-05-25 |
| F6: Trailing Edit | ✅ Pass | Deployed 2026-05-25. ⚠️ Superseded 2026-09-08 — see Phase 4 "Trailing Edit Redesign + Re-parse Redemotion" |
| F7: History Log | ✅ Pass | Deployed 2026-05-25 |
| F8: Push Notifications | ✅ Pass | Deployed 2026-05-25 — activation steps required |
| F9: Onboarding | ✅ Pass | Deployed 2026-05-25 |
| F10: Settings | ✅ Pass | Deployed 2026-05-25 |

**Deferred to Phase 3:** Recommended foods, medications categories in schema.
**Known regressions:** None.

---

## Phase 3 — App Store Launch ✅ Complete

### Architecture Decision — Locked (2026-05-30)
**Capacitor with Next.js static export.** `output: 'export'` bundles HTML/JS/CSS into the native binary. API routes stay on Vercel, called via full URL from native. Same codebase for web and native. See `plans/PHASE-3.md` for full implementation details.

### Open Decisions — Locked 2026-06-01
1. **Push notifications in native:** ✅ Option B — push UI hidden in native wrapper. Web push remains active for web users. FCM/Capacitor push deferred to Phase 4.
2. **FAI branding:** ✅ No contact made. Use "food allergy tolerance program" in all Phase 3 copy. FAI outreach deferred to Phase 4.
3. **Apple Developer Program:** ✅ Enroll during F1 when physical device testing requires it.
4. **Firebase:** ✅ Not needed. Moot with Option B.

### Phase 3 Features

#### F0: Daily View UX Fixes ✅ Complete — deployed 2026-06-09

#### F0.1: Calendar-Anchored Day Dating ✅ Complete — confirmed in production 2026-06-23
**Architecture (as built):** Position is fully derived — `positionIndex = daysSinceCycleStart − skipCount`, computed live. `dose_state.current_week`/`current_day` are write-only debug cache; application never reads them. Full design: `docs/superpowers/specs/2026-06-20-calendar-anchored-day-dating-design.md`.

**Supersedes:**
- Phase 2 F4 completion-count-based week/day advancement
- Phase 3 F0 "treatment day does not advance on calendar time" rule

#### F1: Capacitor Wrapper ⚠️ Dev Complete — simulator verification inconclusive (carry forward)
Build commands:
- `npm run build:native` — renames `app/api` → `app/_api`, runs next build, restores `app/api`, runs `npx cap sync ios`
- `npm run cap:open:ios` — opens Xcode workspace
- `npm run cap:open:android` — opens Android Studio

App icon: ✅ final icon in place 2026-06-23. Generated via `npx @capacitor/assets generate`.

Required env var: `NEXT_PUBLIC_API_BASE_URL` = `https://tippal.behrman.dev` — native app uses this to call Vercel API routes. Must be set in `.env.local` before any native build.

#### F2: Parser PII Hardening ✅ Complete

#### F3: Schema v2 — Recommended Foods + Medications ✅ Complete — deployed 2026-06-24

#### F4: New Food Cycle Flow ✅ Complete — deployed 2026-06-26

#### F5: Privacy Policy ✅ Complete — live at tippal.behrman.dev/privacy

#### F6: Medical Disclaimer ✅ Complete — live at tippal.behrman.dev/disclaimer

#### F7: App Store Submission 📋 Active as of 2026-09-13 — see "iOS App Store Publishing" under Phase 4

#### F8: Open Source Repo 📋 Pending Phase 3.6 completion

---

## Phase 3 — Completion Record

| Feature | Result | Notes |
|---|---|---|
| F0: Daily View UX Fixes | ✅ Pass | Deployed 2026-06-09 |
| F0.1: Calendar-Anchored Dating | ✅ Pass | Deployed and confirmed in production 2026-06-23 |
| F1: Capacitor Wrapper | ⚠️ Conditional | Dev complete. Partially re-verified 2026-07-08 — app builds/launches/renders correctly in Simulator (previously errored before this point). Authenticated flow still needs a Simulator test with real Supabase credentials before App Store submission. |
| F2: Parser PII Hardening | ✅ Pass | |
| F3: Schema v2 | ✅ Pass | Deployed 2026-06-24 |
| F4: New Food Cycle Flow | ✅ Pass | Deployed 2026-06-26 |
| F5: Privacy Policy | ✅ Pass | Live at /privacy |
| F6: Medical Disclaimer | ✅ Pass | Live at /disclaimer |
| F7: App Store Submission | 📋 Active as of 2026-09-13 | Phase 3.6 sign-off received 2026-07-08. Still needs F1's authenticated-flow Simulator re-verify. Brainstorm underway — see "iOS App Store Publishing" under Phase 4. |
| F8: Open Source Repo | 📋 Unblocked, not started | Phase 3.6 sign-off received 2026-07-08. No blockers remaining. |

---

## Phase 3.5 — Mobile UI Redesign ✅ Complete (2026-06-30)

### Design Decisions — Locked (superseded by Phase 3.6 palette update)

> ⚠️ Color tokens below were the original Phase 3.5 spec. They are superseded by Phase 3.6. All other design decisions remain locked.

| Decision | Detail |
|---|---|
| Direction | Family app — warm palette, rounded cards |
| Mode | Light only |
| Child name in header | Child's first name, not family name (e.g. "[Name]'s Tip Pal") |
| Bottom nav | 4 tabs: Today · History · Rec. Foods · Settings — replaces link-based nav |
| Program progress | SVG ring around child avatar — fills clockwise, Visit N of 25 |
| Buffer days | Replaces week progress bar in header — label + bold number + ⓘ info button |
| Buffer days ⓘ explanation | Conditional on `flies_to_appointments` (Travel Day Buffer, Phase 4). Base text: "Buffer days are the days between completing your final week of dosing and your next clinic appointment. Your program requires at least 7 days on the final week's dose before your visit. Buffer days show how much cushion you have — so you know you're on track. Note: The day of your appointment..." — if the family flies to appointments: "...and the day before (for travel) are not counted as buffer days." If not: "...is not counted as a buffer day." |
| Week badges on treatment foods | Hidden when all foods in sync; shown per-food only when diverged |
| Group food interaction | Checkbox completes all; chevron expands/collapses independently; no auto-expand on check |
| Medications on daily view | Inline in AM/PM food list — not a separate screen |
| SLIT on daily view | Parsed as medication, rendered with medication card treatment |
| Skip links | Skip morning = informational only (logs, does not freeze position). Skip evening = freezes position (same behavior as old Skip Day). |
| Web layout | max-width 430px centered container. Desktop gutter background set by palette. |
| Visit sequence | Launch → Visit 1–20 → Tolerance 1 → Tolerance 2 → Remission 1 → Annual Remission (25 total) |

### Architecture Change — Treatment Food Week/Day Tracking (locked)

**New model (replaces single global week/day counter):**
- Each treatment food stores its own `week` and `day` in `treatment_food_progress` Supabase table (`family_id`, `food_name`, `week`, `day`, `completed_days`, `last_completed_at`)
- **Global week/day** (displayed in header) = the furthest-behind treatment food at all times
- **Buffer days** calculated against the global (slowest) counter
- **Per-food week badges** hidden when all foods share the same week/day; shown when any food diverges
- Complete Day gate: all evening treatment foods must be checked
- Each checked treatment food advances its own counter independently on day complete
- An individually skipped treatment food stays on its current day — does not advance
- A full evening skip blocks Complete Day entirely
- Migration: existing global `week`/`day` seeded into all treatment foods on first load

**Example scenario:** Peanut Gelatin on Wk 7 Day 3, Uncooked Mare Milk on Wk 1 Day 1. Header shows "Week 1, Day 1" (furthest behind). Per-food week badges shown on both cards. Completing a day where both are checked: Peanut → Wk 7 Day 4, Mare Milk → Wk 1 Day 2. Header updates to "Week 1, Day 2". If only Peanut checked (Mare Milk individually skipped): Peanut advances, Mare Milk stays at Day 1. Header remains "Week 1, Day 1".

### Phase 3.5 Features

#### F0: Design System Foundation ✅ Pass
#### F1: Daily View Redesign ✅ Pass — Dan sign-off received
#### F2: Header Child Name + Photo ✅ Pass
#### F3: Treatment Food Data Model Migration ✅ Pass
#### F4: Medications on Daily View ✅ Pass
#### F5: Recommended Foods Screen Redesign ✅ Pass
**Tab labels (approved design):** 'This week' (current protocol week pip counters per food) and 'History' (flat collapsible list per week, food name + pip row, no grouping). Nav label: 'Rec. Foods'. Screen title: 'Recommended Foods'. Pip dots: 5 per food, orange filled = given, empty = remaining. Label: '3–5 per week'. No count prefix before dots.
#### F6: History Screen Redesign ✅ Pass
#### F7: Settings Screen Redesign ✅ Pass
#### F8: New Food Cycle Flow Redesign ✅ Pass
**Done screen ring animation (approved design):** Large child avatar with two-layer SVG progress ring. Ghost arc (`#ff9966`, 55% opacity, drawn on top) shows previous visit position. Sky blue arc (`#01d4f1`) animates from zero to new visit position on screen load (1.4s ease, cubic-bezier). Legend below avatar: old visit label / new visit label. Buffer days shown immediately (calculated from appointment date confirmed on review screen). This spec carries into Phase 3.6 — ring colors must update to `#01d4f1` for the new arc per the new palette.

**Dogfooding bugs found (2026-09-08), ✅ fixed 2026-09-09** as part of "Trailing Edit Redesign + Re-parse Redemotion" (Phase 4) — same underlying code (`app/new-cycle/page.tsx` → `components/NewCycleFlow.tsx`), fixed together per the approved spec rather than as a separate pass:

1. **Maintenance foods copy/spec conflict.** The intro screen (`app/new-cycle/page.tsx:250`) states "Maintenance foods are kept and may be additive," and the review screen's maintenance diff (`app/new-cycle/page.tsx:380-403`) only ever computes `kept`/`new` — never `removed` or `updated`. This was already decided against once and never carried through to the UI: `docs/superpowers/plans/2026-06-25-new-food-cycle.md` (self-review, line 1011) records *"BRIEF said 'maintenance foods never wiped — additive only.' Owner overrode: all food categories replace entirely. The new plan of care is exhaustive"* — but the intro copy and diff logic were never updated to match that override. **Re-confirmed with Project Owner 2026-09-08:** maintenance foods sync/update per the new plan of care exactly like treatment foods, not additive. Corrected rule, effective now: New Food Cycle replaces all food categories (treatment, maintenance, weekly) entirely from the new plan of care — nothing is additive.
2. **Maintenance foods review screen missing "Removed" status.** Direct consequence of Bug 1's stale additive assumption — the maintenance diff (`app/new-cycle/page.tsx:387-389`) has no equivalent of treatment foods' `removedTreatment` computation (line 322-324, 366-375). A maintenance food dropped between visits (e.g. a milk type) silently disappears from the review screen instead of showing a "Removed — not in new plan" badge. Fix direction: apply the same `removed`-diff pattern already built for treatment foods to maintenance foods too, once Bug 1's corrected rule lands.
3. **Starting position override not reflected on the confirm/success screen.** `app/new-cycle/page.tsx:536` hardcodes `{ label: "Starting position", value: "Week 1, Day 1" }` on the success screen regardless of what was actually chosen in the per-food position stepper (`positionEntries`, set at line 139 and 162). A Project Owner who set, say, Week 1 Day 2 during setup sees "Week 1, Day 1" on the summary regardless.

#### F9: Onboarding Flow Redesign ✅ Pass
#### F10: Auth Screen Redesign ✅ Pass

---

## Phase 3.5 — Completion Record

| Feature | Result | Notes |
|---|---|---|
| F0: Design System Foundation | ✅ Pass | Tokens, bottom nav, component primitives, 430px web container |
| F1: Daily View Redesign | ✅ Pass | Dan sign-off received |
| F2: Child Name + Photo | ✅ Pass | |
| F3: Treatment Food Data Model | ✅ Pass | `treatment_food_progress` table |
| F4: Medications on Daily View | ✅ Pass | |
| F5: Recommended Foods Screen | ✅ Pass | |
| F6: History Screen | ✅ Pass | |
| F7: Settings Screen | ✅ Pass | |
| F8: New Food Cycle Flow | ✅ Pass | |
| F9: Onboarding Flow | ✅ Pass | |
| F10: Auth Screen | ✅ Pass | |

**Known issues carried into Phase 3.6:**
- Coral-orange palette does not match app icon — replaced in Phase 3.6
- White gap visible above header on iOS — safe area fix in Phase 3.6
- Bottom nav home indicator clearance insufficient — safe area fix in Phase 3.6
- Three card categories not visually distinct enough for colorblind users — fixed in Phase 3.6

---

## Phase 3.6 — Palette + iOS Hardening 📋 Active

> Single-feature phase. Colors and iOS fixes only. No layout, logic, or feature changes.
> Prerequisite: Phase 3.5 confirmed complete. ✅

### Features

#### F1: Color Scheme Migration + iOS Best Practice Fixes
**Goal:** Replace the coral-orange palette with the icon-derived navy/cyan/amber palette. Apply four iOS best practice fixes. No layout, logic, or feature changes.
**Priority:** P0 — blocks App Store submission (Phase 3 F7)

---

**ACCEPTANCE CRITERIA**

**Color tokens**
- All color tokens in globals.css replaced per new palette using Tailwind 4 `@theme` directive
- No hardcoded hex values from the old coral-orange palette (`#ff6b35`, `#fffbf7`, `#fff0e6`, `#9b6fd4` etc.) remaining anywhere in the codebase
- New token values:

```
--color-primary:              #0a1f6e   /* deep navy — header, nav background */
--color-primary-mid:          #1a3a8a   /* royal blue — CTAs, checks, section labels */
--color-primary-light:        #dde8ff   /* light blue — morning section icon bg */
--color-primary-pale:         #eef2ff   /* checked maintenance card bg */
--color-primary-border:       #c5d0f0   /* default card border */
--color-primary-checked:      #7a9ae8   /* checked maintenance card border */
--color-primary-muted:        #c5d0f0   /* disabled CTA bg */
--color-primary-text:         #5a78c4   /* muted text, skip links, counts */

--color-bg:                   #f0f4ff   /* app background */
--color-bg-secondary:         #e8eeff   /* day nav bg, secondary surfaces */
--color-surface:              #ffffff   /* cards */

--color-text-primary:         #0d1f5c
--color-text-secondary:       #3b5ab8
--color-text-muted:           #5a78c4
--color-text-section:         #1a3a8a   /* section label headers */

--color-ring-new:             #01d4f1   /* cyan arc — from app icon wave */
--color-ring-track:           rgba(255,255,255,0.18)

/* Treatment foods — cyan */
--color-treatment-bg:         #e0f8fd
--color-treatment-bg-checked: #b8f0fa
--color-treatment-border:     #00b8d9
--color-treatment-border-checked: #007a94
--color-treatment-check:      #007a94
--color-treatment-text:       #007a94
--color-treatment-badge-bg:   #b8f0fa
--color-treatment-badge-text: #007a94
--color-evening-icon-bg:      #d4f5fc

/* Medications + SLIT — amber/yellow */
--color-med-bg:               #fff8e8
--color-med-bg-checked:       #fef0c0
--color-med-border:           #e8c240
--color-med-border-checked:   #c49a00
--color-med-check:            #c49a00
--color-med-text:             #8a6a00

/* Status */
--color-complete:             #4caf50
--color-partial:              #e09a3a
--color-danger:               #e05252
--color-warning-bg:           #fff8e1
--color-warning-border:       #ffe082
--color-warning-text:         #795548
```

**Three card categories — colorblind-safe (differ in hue AND luminance)**
- Maintenance foods: white card `#ffffff`, border `#c5d0f0`, check `#1a3a8a`
- Treatment foods (evening): cyan card `#e0f8fd`, border `#00b8d9`, check `#007a94`
- Medications + SLIT: amber card `#fff8e8`, border `#e8c240`, check `#c49a00`
- SLIT parsed from plan of care must render with amber (medication) card treatment — not food
- All three card types must be distinguishable without relying on hue alone — verified by Dan (protanopia) before sign-off

**Header layout — daily view only**
- Avatar wrapper: 76×76px, SVG ring `viewBox="0 0 76 76"`, `r=34`, `stroke-width=6`
- Ring track: `rgba(255,255,255,0.18)`. Ring arc: `#01d4f1`, fills clockwise from 12 o'clock
- Arc fill: `(visitIndex / 25) * 2π * 34` — visitIndex = position in full visit sequence
- Avatar inner circle: `position: absolute`, `inset: 8px` on all sides, `border-radius: 50%`, `overflow: hidden` — must render as a perfect circle with no visible background ring showing behind the photo
- Header text column (right of avatar), four lines top to bottom:
  - Line 1: child name — 11px, `rgba(255,255,255,0.65)`
  - Line 2: "Visit N of 25" — 12px, `rgba(255,255,255,0.80)`, weight 400
  - Line 3: "Week N, Day N" — 16px, `#fff`, weight 600 (reduced from 20px to fit on one line)
  - Line 4: appointment bubble — frosted pill `rgba(255,255,255,0.15)`, no emoji, text only
- Visit number and Week/Day must be on separate lines — never combined on one line

**iOS safe area — top (blocking QA failure if not met)**
- Header background `#0a1f6e` extends to absolute top of screen — zero white gap visible above it on any iPhone in any state
- Apply `padding-top: env(safe-area-inset-top)` to header's outermost element
- `body` and `html`: `margin: 0; padding: 0; background: #0a1f6e`
- `capacitor.config.ts` AND `ios/App/App/capacitor.config.json` both have `StatusBar.overlaysWebView: true` — both files must be in sync
- Run `npx cap sync ios` after any config change
- QA must verify on iOS Simulator (iPhone 15 Pro target) — any white gap above the header is a blocking failure

**iOS safe area — bottom**
- Bottom nav container: `padding-bottom: env(safe-area-inset-bottom)`
- Nav background color extends below icon/label area into the safe zone (background fill only — no tappable elements in the home indicator zone)
- Resolves to 34px on Face ID iPhones — verified in iOS Simulator
- Prevents accidental home gesture triggers when tapping bottom nav items

**Viewport meta tag**
- Exactly one `<meta name="viewport">` tag across entire project
- Remove all duplicates in `layout.tsx`, `_document.tsx`, or any other file
- Required: `content="width=device-width, initial-scale=1, viewport-fit=cover"`
- `viewport-fit=cover` is required — without it `env(safe-area-inset-bottom)` returns 0 after Next.js client-side navigation via `next/link`

**Text scaling**
- Add to top of `globals.css`: `html { -webkit-text-size-adjust: 100%; }`
- Prevents iOS from auto-scaling text on orientation change

**Web layout**
- Desktop gutter background: `#e8eeff` (replaces old warm off-white — matches new palette)
- `app-container` max-width 430px, centered, `background: var(--color-bg)` unchanged

---

**DEFINITION OF DONE**
- All color tokens updated, no old hex values remaining anywhere
- Build passes, no regressions on any existing feature
- Dan verifies card colors are distinguishable with protanopia — blocking sign-off
- Dan verifies zero white gap at top of screen on iOS Simulator (iPhone 15 Pro) — blocking sign-off
- Dan verifies bottom nav taps do not trigger home gesture — blocking sign-off
- Single viewport meta tag with `viewport-fit=cover` confirmed across all files
- Dan sign-off required — UI gate

**CONSTRAINTS**
- Colors, safe area fixes, viewport tag, and text scaling only
- No layout, component, logic, routing, or feature changes beyond header text layout above
- Do not change font sizes other than Week/Day header line (20px → 16px)
- Do not change any Phase 3.5 logic, data model, or routing

---

## Phase 3.6 — Completion Record

| Feature | Result | Notes |
|---|---|---|
| F1: Color Scheme Migration + iOS Fixes | ✅ Pass | Code complete, reviewed (18-task subagent-driven build, all task reviews + final whole-branch review clean), deployed to production tippal.behrman.dev and pushed to GitHub. All Definition of Done items pass — see checklist below. |

**Build process note:** Implemented via `docs/superpowers/specs/2026-07-04-phase-3.6-f1-color-ios-hardening-design.md` → `plans/PHASE-3.6-F1.md` (18 tasks) → subagent-driven-development execution, all directly on `main` (no worktree, by Dan's choice). Deployed to production via direct `vercel --prod` CLI deploy 2026-07-07; GitHub push completed same day once Dan authenticated `gh` locally.

**Post-deploy fixes (found via Dan testing the installed PWA on iPhone 17 Pro Max, then via Claude Code running the actual Capacitor Simulator build):**
1. Top safe-area gap — was stale PWA cache from before the deploy, not a code bug. Resolved by deleting and re-adding the home-screen icon.
2. Side gutters (pale, then navy) — real bug: the `@media (min-width: 431px)` desktop-gutter breakpoint (`globals.css`) assumed no phone would exceed the 430px `app-container` width. iPhone 17 Pro Max's CSS viewport width does. Fixed in two commits: raised the breakpoint to 768px (matches Tailwind's `md:`), then made `.app-container`'s `max-width: 430px` conditional on that same breakpoint (was unconditional, capping the container even on phones wider than 430px). Confirmed fixed by Dan on-device.
3. Bottom nav visible on hidden routes (login/setup/onboarding/privacy/disclaimer) in the native app only — `next.config.ts`'s `trailingSlash: true` (native-only) makes `usePathname()` return e.g. `/login/` instead of `/login`, so `BottomNav.tsx`'s `HIDDEN_ROUTES` set (bare paths) never matched. Found during the Capacitor Simulator re-verify below; fixed by normalizing the trailing slash before matching. Confirmed fixed via simulator screenshot before/after.

**Definition of done checklist:**
- [x] All color tokens updated, no old hex values remaining — repo-wide grep sweep clean, confirmed independently twice
- [x] Build passes, no regressions — `npm run build` clean, final whole-branch review found zero dangling `var()` references and zero scope creep
- [x] Dan verifies card colors distinguishable with protanopia — confirmed 2026-07-07
- [x] Dan verifies zero white/pale gap at top and sides — confirmed on real device (iPhone 17 Pro Max, PWA) and via Capacitor Simulator (iPhone 17 Pro) — 2026-07-07/08
- [x] Dan verifies bottom nav taps do not trigger home gesture — confirmed 2026-07-07
- [x] Single viewport meta tag with `viewport-fit=cover` confirmed — single-sourced via Next `Viewport` export, no manual duplicates found
- [x] Capacitor simulator re-verified (carry forward from Phase 3 F1) — built and ran on iPhone 17 Pro simulator 2026-07-08, safe-area confirmed correct, uncovered and fixed the bottom-nav bug above
- [x] Dan sign-off received — 2026-07-08

---

## Phase 4 — Engagement 📋 Planned
> First draft. Details locked after Phase 3.6 is confirmed.

#### Milestone Email — Donation Ask
**Goal:** After a user completes their first full day, send a triggered email with a soft donation ask.

Key spec:
- Trigger: first Complete Day event per account, ever
- Content: brief personal note from Dan, what the app is, optional donation link (Buy Me a Coffee or equivalent)
- Donation link is external web only — not inside the iOS app (App Store policy)
- One email per account, never repeated

---

#### Emergency Medication Expiry Tracker
**Goal:** Track expiration dates for all scenario kit medications and EpiPens.

Scenario kit medications to track:
| Medication | Scenario(s) |
|---|---|
| Benadryl (12.5mg/5ml) | 1, 2, 3 |
| Famotidine (40mg/5mL) | 1, 2, 3 |
| Prednisolone (15mg/5ml) | 2, 3 |
| Claritin | 3 |
| Activated Charcoal (25g) | 3 |
| EpiPen | 3 |

Key spec:
- Dedicated screen: Scenario Kit / EpiPens grouped separately
- Each item: name, scenario label (kit items only), expiration date, status (OK / Expiring Soon / Expired)
- Default warning window: 30 days for kit medications, 60 days for EpiPens
- Warning window adjustable per user in settings
- Expired items: high visual urgency, sorted to top
- Notifications fire at warning threshold per item and again on expiration date
- Add, edit, delete items with single confirmation
- Shared state — both users see the same list, both receive notifications
- EpiPens tracked individually by location label (e.g. "Home," "School bag")

---

#### Food Grouping ✅ Shipped (2026-06-24, commit `d3a7cbf`)
**Goal:** Allow composite foods (e.g. morning jam with mixed seeds) to be checked off as one item with the ability to expand and check individual components on days when not all are served.

**Status:** Built and wired end-to-end — this backlog entry previously described it as unbuilt, which was stale; corrected 2026-07-30. Implementation:
- Data model: `FoodGroup` type (`lib/types.ts`) — `id`, `name`, `foodNames[]`, `sortOrder`. Persisted as `food_groups` jsonb on `dose_state` (`supabase/migrations/20260624_food_groups.sql`), via `fetchFoodGroups`/`saveFoodGroups` (`lib/supabase.ts`)
- Group management UI: `GroupsManager.tsx`, wired into `/settings` — create/rename/delete, assign maintenance/weekly foods to at most one group, stale-member foods (no longer in current schedule) shown flagged but not auto-removed
- Daily view: `FoodGroupRow.tsx` (rendered via `MorningSection.tsx`) — checkbox completes all members simultaneously; chevron expands/collapses independently, no auto-expand on check; partial-checked state shows a partial border
- Scope as built: maintenance + weekly foods only (Day 7 weekly foods included) — treatment foods and medications are not groupable, matching the per-food independent-position model for treatment foods

**Not yet built:** Cross-category logging into the Recommended Foods counter — see below.

---

#### Cross-Category Logging (Recommended Foods) ✅ Shipped (2026-07-30, commits `f0bfef3`, `9bdf19a`)
**Goal:** Checking a food on the daily view or in Trailing Edit should credit any matching Recommended Foods entry toward its weekly frequency target.

**Status:** Built, reviewed, and live-QA'd — see `docs/superpowers/specs/2026-07-30-cross-category-logging-design.md` for the full design. Final scope, per Dan's direction during implementation, is broader than the original spec below: credit applies to **any** food checkbox on the daily view (standalone maintenance/weekly/treatment food, or a group member toggled individually or via the group's bulk checkbox) and in Trailing Edit — not group check-offs only. Symmetric on check/uncheck, case-insensitive name match, real-time, no new UI. `applyCrossCategoryCredit` (`lib/schedule.ts`) is the pure matching/credit function, covered by 13 unit tests (`lib/schedule.test.ts`, first test suite in this repo — added Vitest).

Superseded key-spec bullets (kept for history): ~~counter increments only on full group check-off~~ → now any individual or group check-off; ~~single-component checks never count~~ → they do now, per Dan's explicit direction.

---

#### Reaction Ramp ✅ Complete — Project Owner UI sign-off received (2026-09-01)
**Goal:** When a reaction occurs mid-cycle, allow a parent to enter a clinic-prescribed ramp-back plan for any affected treatment and maintenance foods. The week/day counter freezes for the duration, treatment food doses are overridden per the ramp plan, and the counter resumes only when all treatment food ramp steps are complete.

**Status:** Built via brainstorm → plan → subagent-driven-development (9 tasks) → reviewed, deployed to production via Vercel auto-deploy. Design spec: `docs/superpowers/specs/2026-08-13-reaction-ramp-design.md`. Implementation plan + full ledger: `plans/PHASE-4-REACTION-RAMP.md`. **Signed off in full by Project Owner 2026-09-01** — Settings wizard (Start/Edit/Cancel flow), daily view ramp banner, and treatment/maintenance dose overrides all approved. No separate formal QA-agent test-suite pass was run beforehand; the sign-off covers UI only and stands independent of that per this project's gate rule. Real-world validation came from dogfooding: four rounds of post-ship P0/production fixes below, all found via live production use and each independently re-verified.

**Post-ship P0 fix (`d47357e`, `6b314fe`, `235d5ef`) — missed-day reconciliation:** Dan reported a missed day (Saturday) during an active ramp was invisible in History with nothing to correct via Trailing Edit. Root cause: the original final review's Fix 5 made the lazy auto-rollover skip *entirely* whenever a ramp is treatment-active, instead of just correctly branching its position-advancement logic — so no `dose_log` row got written at all for a missed day mid-ramp. Fixed by extracting the ramp-vs-position decision (previously only inline in `handleCompleteDay`) into two new pure, tested functions in `lib/schedule.ts` (`advanceProgressForDay`, `resolveRampAfterAdvance`) and using them in both `handleCompleteDay` and the reconciliation block — reviewed at the highest scrutiny level used in this project (opus reviewer, 12 named correctness checks, all confirmed, no-ramp case independently re-verified byte-identical). Two Important follow-ups closed same-day: `appendPreviousRamp` now dedupes by `startedAt` (prevented a duplicate history-entry risk on a specific write-order failure), and added the missing regression test for the exact branch deciding whether a real dosing position advances during a maintenance-only ramp tail. 47/47 tests passing. Time-sensitive: fix must be live and Dan must reload before the missed day ages out of the single-most-recent-day reconciliation window.

**Post-ship P0 fix (`11c1fa0`) + reorder (`e38c510`):** Dan reported a P0 usability bug — the ramp step editor's dose/days number fields (shared by treatment and maintenance) snapped back to `0`/`1` mid-edit whenever cleared, since `onChange` re-clamped on every keystroke and fought the controlled input; the field was effectively impossible to edit down from its current value. Fixed by decoupling displayed text from the committed number — local per-field text state while focused, parsed/clamped/committed only on blur. Also moved the "Start/Edit Reaction Ramp" Settings entry up to sit directly after "Program day (auto)" (was previously near the bottom, between New food cycle and Re-parse schedule), per Dan's request, pure JSX relocation with no logic change.

**Post-ship fix (`3c10ad5`):** Dan reported in production that maintenance foods belonging to a food group (his "seeds and nuts" group) were entirely missing from the ramp wizard's maintenance food list. Root cause: the final review's Fix 3 had deliberately excluded grouped maintenance foods from the wizard rather than threading dose-override support into `FoodGroupRow` (the smaller of two fixes at the time). Reversed — `FoodGroupRow` now accepts and applies `maintenanceRampOverrides` on its expanded per-member dose display, `MorningSection` passes it through, and the wizard's exclusion was removed entirely. `handleCompleteDay` was already correct for grouped foods (ramp-step advancement fires off the same `morning-<name>` checkbox key regardless of grouping) — this was a display-only gap plus a wizard entry-blocker, not a state bug.

**Open decisions — Architect must resolve before Dev starts:**
1. Storage: `reaction_ramp` as a new JSONB column on `families` table vs. a new dedicated table. Architect to evaluate and lock.
2. `ramp_active: true` flag on `dose_log` rows written during ramp — confirm this fits the existing `dose_log` schema or document the required migration.
3. Maintenance "same ramp for all" shortcut: app stores resolved doses per food (not the rule), so there's no ambiguity if foods have different units. Architect to confirm data model handles this correctly.

**Data model:**
```json
{
  "active": true,
  "ramp_day": 0,
  "started_at_week": 2,
  "started_at_day": 4,
  "treatmentFoods": [
    {
      "name": "Uncooked Mare Milk",
      "steps": [
        { "dose": 12.5, "unit": "ml", "days": 7 },
        { "dose": 20, "unit": "ml", "days": 7 }
      ],
      "returnDose": 30,
      "returnUnit": "ml",
      "currentStep": 0,
      "daysInStep": 0,
      "complete": false
    }
  ],
  "maintenanceFoods": [
    {
      "name": "Denatured Donkey Milk",
      "steps": [
        { "dose": 60, "unit": "ml", "days": 5 },
        { "dose": 75, "unit": "ml", "days": 5 }
      ],
      "currentStep": 0,
      "daysInStep": 0,
      "complete": false
    }
  ]
}
```

**Schema notes:**
- `returnDose`/`returnUnit` on treatment foods: the food's current scheduled dose for that week, stored at ramp creation time so it survives any schedule re-parse during the ramp
- Maintenance foods have no `returnDose` — they return to the scheduled maintenance dose automatically when complete
- `ramp_day` is a simple incrementing counter of Complete Days since ramp started
- `started_at_week`/`started_at_day` are the frozen counter values — counter resumes from here when ramp ends

**Setup flow (Settings):**
- "Start Reaction Ramp" option in Settings, below New Food Cycle
- Screen 1 — Treatment Foods: all current treatment foods listed; current week dose shown as read-only reference; step editor (dose/unit/days per step, add/remove steps); foods can be excluded from the ramp
- Screen 2 — Maintenance Foods: toggle "Also adjusting maintenance foods?" (default off); if on — Option A "Same ramp for all" (one set of steps applied to all foods, resolved per-food doses stored) or Option B "Different per food" (individual step editors); current dose shown as read-only reference per food
- Screen 3 — Review + Confirm: full summary of every food and its steps; confirm writes ramp to Supabase and freezes counter immediately

**Daily view during ramp:**
- Banner below visit/week/day header: "Reaction Ramp · Day [N] — Edit" — tapping Edit routes to Settings ramp editor
- Treatment foods show current ramp step dose instead of scheduled week dose; CAPPED label preserved if food was originally CAPPED
- Maintenance foods show current ramp step dose instead of normal maintenance dose; prep notes unchanged
- Foods not in the ramp show normal scheduled doses, unaffected
- Complete Day gate unchanged — all evening treatment foods required
- On Complete Day: logs to dose_log as normal with `ramp_active: true`; resets checkboxes; increments `ramp_day`; for each food in ramp increments `daysInStep` — when `daysInStep >= steps[currentStep].days` advance `currentStep` and reset `daysInStep`; when no next step mark food `complete: true`; does NOT advance week/day counter
- When all treatment foods are `complete: true`: set `active: false`, resume counter from `started_at_week`/`started_at_day`, remove banner, write history entry "Reaction Ramp completed — Day N"
- Maintenance foods that haven't finished their steps continue showing ramp doses after counter resumes — they do not block the counter

**Cancel / Edit:**
- Cancel (Settings): single confirmation tap, clears ramp, counter resumes from frozen position immediately, all foods return to scheduled doses
- Edit (Settings): loads setup flow pre-populated with current ramp data; on confirm replaces ramp entirely; counter remains frozen

**Constraints:**
- No new food cycle — this is a temporary deviation within the current cycle
- Complete Days during ramp do not count toward the 7-day minimum — that clock restarts when the ramp ends
- Parser is never involved — ramp is entered manually only
- Treatment foods not in the ramp show normal scheduled doses, unaffected
- Both users see identical ramp state in real time

**QA:**
- Start ramp → counter freezes, banner appears, affected foods show ramp doses, unaffected foods unchanged
- Complete Day during ramp → ramp_day +1, daysInStep increments per food, week/day counter unchanged
- Step completion → food auto-advances to next step dose after correct number of Complete Days
- All treatment food steps complete → counter resumes from frozen position, banner removed, foods return to returnDose/scheduled dose
- Maintenance ramp outlasts treatment ramp → maintenance foods continue showing ramp dose, counter moves freely
- Cancel → counter resumes immediately, all foods return to scheduled doses
- Edit mid-stream → ramp replaced entirely, counter remains frozen
- dose_log entries during ramp carry ramp_active: true
- Both users see identical ramp state in real time
- "Same ramp for all" maintenance: each food stores resolved doses, correct dose shown regardless of differing units
- CAPPED label preserved on ramp dose if food was originally CAPPED

---

#### Travel Day Buffer 🔧 Implemented (2026-09-01), pending Project Owner UI sign-off
**Goal:** Families who fly to appointments have a planned skip day before their appointment accounted for automatically in the buffer calculation.

**Status:** Built via brainstorm → plan → subagent-driven-development (8 tasks) → whole-branch review, all clean. Design spec: `docs/superpowers/specs/2026-09-01-travel-day-buffer-design.md`. Plan + full task ledger: `plans/PHASE-4-TRAVEL-DAY-BUFFER.md`, `.superpowers/sdd/progress.md`. Migration applied to production, confirmed live via direct SQL query. Not yet Project Owner-signed-off — see Current Status above.

Key spec:
- Onboarding asks: "Do you travel to your appointments?" with note: "If you fly or travel the day before, we'll automatically account for one extra skip day in your buffer calculation."
- Yes/No — no default. User must explicitly choose.
- Same setting accessible in Settings under appointment configuration — families can update if circumstances change
- If Yes: buffer subtracts one additional day from available dosing days. No logging, no tracking, pure math.
- If No: buffer calculation unchanged
- Travel day is always the day immediately before the appointment
- Setting stored on `families` table (`flies_to_appointments: boolean`)

**Constraints:**
- No travel day logging — buffer math only
- No skip entry written to dose_log for the travel day

---

#### Trailing Edit Redesign + Re-parse Redemotion ✅ Merged & deployed to production (2026-09-11) — supersedes Phase 2 F6
**Goal:** Replace the 3-day trailing-edit cap with edit access across the entire current food cycle, make edits apply only on Save with full recomputation from dose history (not just the edited day), and demote "re-parse schedule" from the primary correction path to an edge-case tool — replaced for routine corrections by a new manual foods/doses edit screen.

**Supersedes:** Phase 2 F6 (Trailing 3-Day Edit) — replaced, not layered on top. F6's original entry and the "Trailing edit" Architecture Decisions row remain as historical record, marked superseded.

**Also resolves the floor-semantics question this session's dogfooding (rounds 1-4) kept hitting from different angles:** decision 4 below settles, project-wide, that the position "floor" (the boundary for what History/backfill can ever show or edit) only ever moves on an actual New Food Cycle reset or initial onboarding — never on a routine Settings or DayEditor correction. This confirms (and makes canonical) the direction already applied in `app/settings/page.tsx` (commit `3402d50`, 2026-09-08) and matches round 2's DayEditor fix; it explicitly supersedes the 2026-07-16 design's opposite instruction for Settings.

**Acceptance criteria (Project Owner-confirmed 2026-09-08):**
1. Trailing edit range = entire current food cycle, no day-count cap. No edit floor exists within a live cycle.
2. Edit mode is non-live: entering edit mode lets the user change checkbox state across any day(s) in the current cycle without immediate effect. Nothing recalculates until Save.
3. On Save: week/day position and buffer days are recomputed from full treatment-food dose history across the cycle — not just from the edited day. This is the intended fix path for "forgot to check evening treatment food, need to correct it the next day without breaking current position."
4. Once a food cycle is archived via New Food Cycle, its days become permanently read-only — no further edits, ever. The only trigger that moves the edit boundary is starting a New Food Cycle (or initial onboarding). Routine corrections (Settings, DayEditor) never move it.
5. "Re-parse schedule" is demoted: no longer the routine correction path. Reframed as an edge-case tool for "the original parse was wrong, start over" — relocated deeper in Settings, out of the primary flow.
6. New manual foods/doses edit screen becomes the primary path for correcting maintenance/treatment/dose details without a full re-parse or new cycle. Full scope, ships in this same feature — not deferred.

**Constraints:**
- Recompute-on-save logic must be deterministic and match the existing week-advancement rule (7 Complete Day actions = week increment) applied against corrected history.
- Manual edit screen is for maintenance/treatment/weekly/recommended/medication corrections — not a substitute for New Food Cycle's plan-of-care replacement flow.
- Re-parsing an existing cycle (New Food Cycle) resets in-progress counters/checked-state only — `dose_log` history is never deleted (locked 2026-09-08, in response to a Project Owner report that re-parsing left stale treatment-food locks and stale History markings from the prior cycle).
- New Food Cycle should show an explicit alert/confirmation before this reset, and ask what day the family is actually on — offering to manually fill in past days when the answer isn't Week 1 Day 1 (folds into this ticket rather than a separate one, since it depends on the same recompute-from-history mechanism as decision 3).

**Definition of done:** Architect brainstorm + write-plan pass (own pass, separate from the New Food Cycle bug fixes above), plan saved to `plans/`; implementation reviewed and QA'd per standard gate rules; Project Owner UI sign-off (edit screen, manual edit screen, and re-parse relocation are all UI-facing).

**Status: implemented 2026-09-09**, via brainstorm → write-plan → subagent-driven-development (10 tasks, all independently reviewed clean, one round-trip fix on the ramp carve-out and one critical fix found during final regression — both detailed below). Design spec: `docs/superpowers/specs/2026-09-08-trailing-edit-redesign-design.md` (2 refinement passes during self-review before implementation started). Implementation plan + full task ledger: `plans/TRAILING-EDIT-REDESIGN.md`, `.superpowers/sdd/progress.md`. Built in an isolated worktree (`worktree-trailing-edit-redesign`), then **merged to `main` and deployed to production 2026-09-11** — see the ticket-closing entry below for the merge/deploy/migration detail.

Decisions 1-6 all landed as specified, with one explicit exception: the constraint asking New Food Cycle to offer a guided "fill in past days" flow after a non-day-1 start was **deferred during the Architect brainstorm** (confirmed with Project Owner 2026-09-09) — declining/not-filling-in stays the only behavior for now, consistent with "history is factual, never fabricated." Can be proposed as its own future feature.

**What shipped:**
- `floor_week`/`floor_day` retired entirely — the editable/backfillable boundary is now a direct `date >= cycle_start_date` check, eliminating the two-fields-that-must-always-agree redundancy behind rounds 1-5's bugs. Migration (`supabase/migrations/20260909_drop_navigation_floor.sql`) was written early but **deliberately held back**, and applied to production only after the new code was confirmed deployed and live (2026-09-11) — see the ticket-closing entry below.
- `recomputeFoodProgressFromHistory` (`lib/schedule.ts`) replaces the per-food "edge-only" checkbox lock with a deterministic full-cycle replay on every Trailing Edit save — 6 new unit tests, including the exact round-4/5 production scenario.
- The backfill loop (`app/daily/page.tsx`) now iterates real calendar dates anchored on `cycle_start_date` instead of counting backward from "yesterday" via position-index arithmetic — closes round 5's date-assignment bug at the root instead of patching its symptom again.
- New Food Cycle's position stepper now syncs `cycle_start_date`/`skip_count` to the chosen position (`app/new-cycle/page.tsx` → `components/NewCycleFlow.tsx`) — the actual root cause of round 5's "backfill never runs" bug.
- `DayEditor.tsx`: any treatment-food checkbox on any day in the current cycle is now freely editable (no edge lock), with one narrow, explicitly-scoped exception — a food currently controlled by an active Reaction Ramp is editable only within `[ramp start date, today]` and advances via the existing ramp-step mechanism, not the replay. This ramp carve-out went through its own review round: opus-level review found 2 Important gaps (uncheck/recheck could double-advance a ramp step; completing a ramp through a past-day edit could silently lose its `previous_ramps` archive record) — both confirmed by Project Owner and fixed, re-reviewed clean.
- New Food Cycle bugs 1-3 (Phase 3.5 F8, below) fixed as part of this same ticket, per the approved spec folding them in.
- `app/new-cycle/page.tsx`'s flow extracted into `components/NewCycleFlow.tsx`, reused by a new `/re-parse` route — Settings' "Re-parse schedule" link no longer points at `/setup` (a live, real data-integrity bug: no schedule archiving, no `treatment_food_progress` reset — found and fixed as part of this extraction).
- New "Edit foods & doses" manual edit screen (`/edit-foods`) — writes only `schedules.parsed_data` via the existing `saveSchedule`, verified to never touch `dose_state`/`treatment_food_progress`/`dose_log`.
- **Critical bug found and fixed during the final regression pass, before any of this shipped:** `DayEditor.tsx`'s already-approved code and Settings' `saveFoodPosition` (never covered by any task in this plan) both still updated `cycle_start_date` on every routine position-correcting save — harmless under the old `floor_week`/`floor_day` model, but since `cycle_start_date` is now the *sole* boundary, this would have silently reintroduced the exact "boundary advances on every correction, permanently walling off earlier days" bug this entire redesign exists to eliminate, just relocated onto a different field. Fixed in both files (only `New Food Cycle`/onboarding may still set `cycle_start_date`), re-reviewed clean with independent hand-traces of both write paths.

**Not yet done:** Project Owner UI sign-off (new/manual edit screen, `/re-parse`, and the Trailing Edit flow are all UI-facing) — merge, deploy, and the deferred migration are all complete as of 2026-09-11 (see the ticket-closing entry below); Project Owner explicitly chose to merge ahead of the UI sign-off for this round.

**Recompute Anchor Fix (C1) — ✅ implemented 2026-09-10, blocking production correction applied:** the final whole-branch review (opus-level, cross-task pass — see above) found a second Critical bug the task-level reviews couldn't see: `recomputeFoodProgressFromHistory` always seeded every treatment food's replay at Week 1 Day 1, silently rewinding any food seeded ahead of that (the position stepper, a Settings correction) on the very next Trailing Edit save — including the real production family this whole week's dogfooding was about (Peanut/Walnut never started at Week 1 Day 1). Separately, a live `app/history/page.tsx` gap (C2, fixed same day) let History open a day from a *previous* food cycle with no boundary check, risking orphaned position rows via a stale schedule snapshot.

C2 fixed directly (commit `f025011`, reviewed clean). C1 required real design work — brainstormed, spec'd (`docs/superpowers/specs/2026-09-09-recompute-anchor-fix-design.md`), planned (`plans/RECOMPUTE-ANCHOR-FIX.md`), and implemented via the same subagent-driven-development process (7 tasks, all reviewed clean; one round-trip on Task 3 itself — opus review found a real deploy-ordering hazard and a genuine test-coverage gap on the exact arithmetic path matching the production family's trajectory, both closed same-round).

**What shipped:** a persisted per-food anchor (`anchor_week`/`anchor_day`/`anchor_date` on `treatment_food_progress`, migration `20260910_treatment_food_progress_anchor.sql` — additive with defaults, safe to apply anytime, already applied) — written only by the two genuine "declare this food's position" events (`seedFoodProgress`, Settings' `saveFoodPosition`), never by Trailing Edit itself. The replay now seeds each food from its own anchor and only counts `dose_log` entries dated on/after it. `DayEditor` shows a non-blocking informational note ("Before tracking started for this food") on a pre-anchor day so a parent isn't left wondering why a check didn't move the counter — the checkbox stays fully interactive either way.

**Blocking production correction — done 2026-09-10.** Queried the real family directly rather than guessing (same discipline as every prior round): `dose_state.floor_week/floor_day/cycle_start_date` (still the live boundary on currently-deployed code) turned out to be *not* a trustworthy anchor source here — they reflect a Sep 7 reset via the still-live, still-undeployed-fix `/setup` re-parse bug (documented earlier this session), which resets `dose_state` without ever touching `treatment_food_progress`. Cross-referencing `dose_log` directly, the family's actual stored position (Week 1 Day 7 for both foods) doesn't fully reconcile with an honest replay from the original Sep 2 reset — the gap reflects a week of live dogfooding/manual testing on this real account, not fully captured in `dose_log`. Given genuine ambiguity in reconstructing exact historical truth, chose the safe, conservative anchor: **both foods anchored at their current stored position (Week 1 Day 7), dated today (2026-09-10)** — changes nothing about what the family currently sees, and guarantees no rewind the moment this ships. Applied via direct `UPDATE`, verified by re-query.

**Deploy ordering, confirmed correct:** the anchor migration is additive and was safe to apply immediately (done). The blocking production correction above is also already done. **Both must complete before Tasks 2-5's code deploys** — deploying first would have used the migration's raw defaults (Week 1 Day 1, dated the migration's own run date) and made things *worse* than the pre-fix bug. Both are done now, so this worktree's code is safe to deploy once merged.

**Final cross-cutting review (I1, I2) — ✅ both fixed 2026-09-11.** After the Recompute Anchor Fix's 7 tasks landed, a second final review (opus, covering how the whole Recompute Anchor Fix composes with the C2 fix and the original Trailing Edit Redesign together — not just its own tasks) found 2 more Important findings, both fixed the same day as Tasks 8-9 of `plans/RECOMPUTE-ANCHOR-FIX.md`:

- **I1 (History fails open on a fetch error):** `app/history/page.tsx`'s cycle-start-date boundary guard (added for C2) stayed permissive if `fetchDoseState()` rejected — `cycleStartDate` stayed `null`, so a pre-cycle day could still open for editing. Contradicts this project's established fail-closed precedent for this exact reconciliation subsystem (round 2, commit `267c681`). Fixed (commit `c5ae40e`, reviewed clean): a `boundaryLoaded` state is now set only on a successful fetch, and `handleDayClick` refuses every historical-day click until the boundary is actually known.
- **I2 (same-day anchor ordering gap):** `recomputeFoodProgressFromHistory`'s anchor was date-only (`anchor_date`), which couldn't tell whether a `dose_log` entry for a given calendar day was created before or after that same day's anchor declaration — a same-day Settings correction could silently double-count an already-reflected day. Fixed (commit `c9993fa`, opus-reviewed clean, hand-traced against real rollover semantics): the anchor is now a precise timestamp (`anchor_at`, migration `20260911_food_progress_anchor_at.sql` — `anchor_date` dropped, safe since no deployed code has ever read it), compared directly against `dose_log`'s own `completed_at`. **Production migration already applied**; Peanut/Walnut's rows were automatically re-anchored to the migration's apply-time `now()` (2026-09-11 16:10 UTC), preserving their existing Week 1 Day 7 position with more precision than the prior date-only correction — no manual data fix needed this round.
  - The review's own depth (matching this subsystem's now-established standard) surfaced one more Important gap introduced by I2's own fix: `DayEditor`'s pre-anchor UI note still compared calendar dates while the replay now compared precise timestamps, so an edit to a day that happens to be the anchor's own calendar day (revisited on a later day, since History never opens today's row) could be silently excluded from the replay with no note shown. Fixed same day (commit `a44f9fd`) — the note now compares `entry.completedAt` directly against `fp.anchorAt`, the same comparison the replay itself uses, which also simplified the code. Two pre-existing, unreached Minor findings (an anchor-less `resetFoodProgress` with zero callers; a narrow backfill/anchor rewind edge case identical to the pre-I2 behavior) were noted but not fixed — neither is new, neither is live.

Full test suite (70/70), `tsc`, and `npm run build` all clean after every fix in this round. Full task + review detail: `.superpowers/sdd/progress.md`.

**This closes out the Trailing Edit Redesign + Recompute Anchor Fix ticket end to end** (original 10 tasks + C1's 7 tasks + I1/I2's 3 tasks, every one independently reviewed, every Critical/Important finding fixed and re-verified).

**Merge, deploy, and final migration — done 2026-09-11.** Project Owner explicitly authorized merging straight to `main` for this round, ahead of the standing UI-sign-off gate ("we are only people using it and its not in sync at all right now so its fine for this time"). Sequence: confirmed `origin/main` hadn't moved since the worktree branch was cut (clean fast-forward, no real merge needed) → pushed `worktree-trailing-edit-redesign` (`cde1acd`) directly to `origin/main` → confirmed the resulting Vercel production deployment (`dpl_CKUgZS7kQTguN1UPJvRjwfzhxdGp`) reached `READY` on `tip-pal.vercel.app`/`tippal.behrman.dev` → only then applied the deferred `floor_week`/`floor_day` drop migration (`20260909_drop_navigation_floor.sql`) to production, verified both columns gone via `information_schema.columns`. This was the correct order: applying that migration before the new code was confirmed live would have broken the still-deployed old code, which read/wrote those columns until this exact deploy.

**Two more real production issues found and fixed same day, post-deploy (2026-09-11), both reported directly by Project Owner using the live app:**

1. **`dose_state.cycle_start_date` was still corrupted at `2026-09-07`** — a leftover from the pre-fix `/setup` re-parse bug (which resets `dose_state` without touching `treatment_food_progress`), never itself corrected by Task 6 (which only fixed the per-food anchor, a different field). This silently walled off History editing/selection for every day before Sept 7 and left Sept 2 with no `dose_log` row at all (never reachable by backfill, whose lower bound is `cycle_start_date`). Root-caused directly against production data rather than guessing: `treatment_food_progress.created_at = 2026-09-02 14:46 UTC` for both foods (the real seed moment), and `dose_log`'s own week/day tags for Sept 3-6 form a consistent arithmetic sequence only if `cycle_start_date = 2026-09-01` — four independent signals all agreeing. Corrected directly in production (`cycle_start_date: 2026-09-07 → 2026-09-01`, `skip_count` unchanged at 0), verified. This unblocked History for the full cycle and let the app's own lazy backfill (and the Project Owner's own manual History edits) fill in Sept 1-10 correctly.

2. **A second, more serious regression, found immediately after: the per-food anchor itself (`anchor_at`) was blocking every one of the historical edits from (1) above.** Task 6's original anchor correction (`anchor_date`, dated "today" as a safe stopgap given genuine ambiguity at the time) got silently re-stamped to `2026-09-11 16:10 UTC` — *this morning* — by I2's migration default (`DEFAULT now()`), one day later than Task 6's original choice and, critically, landing on the very day Project Owner tried to correct the family's history. Since `recomputeFoodProgressFromHistory` only replays `dose_log` entries at-or-after the anchor, and every historical edit Project Owner made (Sept 1-10) necessarily has a `completed_at` from those actual days — all before this morning's anchor stamp — **every edit was being silently ignored**, freezing both foods at Week 1 Day 7 no matter what was corrected. This is a direct, serious consequence of Task 6's "safe, conservative, dated today" anchor choice: any anchor dated "today" permanently blocks retroactive correction of anything before that day, which defeats the core purpose of the Trailing Edit Redesign. Root-caused and fixed by reconstructing the food's *true* original anchor from the now-corrected `dose_log` history: hand-traced all 9 consecutive checked days (Sept 2-10) against `advanceFoodProgress`'s real rollover logic starting from a candidate anchor of Week 1 Day 2 (consistent with `cycle_start_date`'s own math) — the trace lands exactly on Week 2 Day 4, matching Project Owner's own expectation from using the app. Corrected directly in production for both Peanut and Walnut: `anchor_week=1, anchor_day=2, anchor_at='2026-09-02 14:46:07.421908+00'` (the food's actual seed timestamp), with `week/day/completedDays/last_completed_at` written to match the verified replay result (`2, 4, 3, '2026-09-10 19:00:00+00'`) so the fix is visible immediately rather than waiting on the next save. This anchor is now durable — future recomputes will consistently reproduce correct results from real history, not freeze again, since the root value (not just a symptom) was fixed.

3. **A related Settings UI bug, found from the same screenshots:** the "furthest behind" badge (and the "Based on X — your furthest-behind food" explainer under "Program day (auto)") was showing on *every* food whenever all foods were tied at the same position — a meaningless claim when nothing is actually behind anything. Fixed (`app/settings/page.tsx`, commit `fc31c43`): both the per-food badge and the explainer text are now suppressed entirely when all treatment foods are in sync, and only appear when there's a genuine divergence to explain.

**A fourth issue, also reported directly from live use the same day:** the Today tab's back/forward navigation (`components/DailyView.tsx`'s `handleNavigate`) restored a past day's checkboxes from `dose_state.completed_days` — a client-side cache written only by this same navigation handler, never reconciled with `dose_log`. Once History/DayEditor started freely editing any day's `dose_log` row directly (this week's redesign), that cache had no way to reflect those edits, so a genuinely-logged day rendered as empty on the Today tab until the user tapped into DayEditor (which always read the real row) — undermining trust that doses were actually recorded. Fixed (commit `2d18b54`): `dayRecords` (already built from `dose_log` for the skipped flag, via `fetchDayRecords`) now also carries `checked_foods`, and `handleNavigate` sources a past day's checkboxes from there instead of the stale cache; the live, not-yet-completed anchor day is untouched, still served from the in-session cache exactly as before. `DayRecord` type and `fetchDayRecords`/two `dayRecords.set` call sites in `app/daily/page.tsx` updated to carry the field through.

All four fixed and deployed same-day. No further production database changes or known UI issues outstanding for this ticket as of 2026-09-11.

**A fifth issue, found the next day (2026-09-12) from a real triple-tap on "Complete Day":** `handleCompleteDay` (`app/daily/page.tsx`) had no re-entrancy guard — it's async, and each invocation reads `foodProgressRef` fresh, so a fast repeat tap fired it again before the first call's writes landed, each treating the still-in-flight state as a separate day. Confirmed directly against production: 3 `dose_log` rows for the family were created within 7 seconds of each other, tagged Week 2 Day 4/5/6 respectively, with byte-identical `checked_foods` — one real action, tripled — advancing the treatment position by 3 days (Week 2 Day 4 → Day 7) instead of 1 (→ Day 5). A related bug in the same function: it never reset `checkedFoods` after advancing, so the new current day rendered pre-filled with the just-completed day's checks instead of starting fresh (reported as "yesterday prepopulated today").

Both fixed (commit `934a9ae`): a ref-based guard makes `handleCompleteDay` a no-op while a save is already in flight (checked synchronously before the first `await`, so even a same-tick repeat tap can't get through), the "Complete Day" button now disables itself and shows "Saving…" while in flight (defense in depth, not the primary guard), and the position-advance now resets `checkedFoods` to `{}` in the same state update.

**Production data corrected to match** (2026-09-12): deleted the 2 duplicate `dose_log` rows (kept the first, genuine one — Week 2 Day 4, Sept 11), corrected both Peanut and Walnut's `treatment_food_progress` back to Week 2 Day 5 / completedDays 4 (one real day's advancement, not three), and reset `dose_state.checked_foods`/`completed_days` to `{}` (both had been written by the buggy pre-fix code and would otherwise have shown the same stale, pre-filled state again on next load even with the code fix in place).

All five fixed and deployed. No further production database changes or known UI issues outstanding for this ticket as of 2026-09-12.

**A sixth issue, reported 2026-09-13 as a recurrence of the same symptom ("today prepopulated with yesterday's, marked skipped") — root-caused against Supabase's own request logs this time, not inferred from app state alone.** The logs showed zero `dose_log` completion POSTs around the incident, and instead a run of ordinary `dose_state` PATCH calls spaced seconds apart — proving this was normal arrow-navigation through History, not a failed "Complete Day" save. The real cause: `handleStateChange`'s debounced save (`app/daily/page.tsx`) fires on every call, including the ones `handleNavigate` makes just to restore/cache what's currently being *viewed* — not only on genuine live edits. Once the prior day's fix made a past day's checkboxes correctly show real `dose_log` content again, that correct content was then being written straight back into `dose_state.checked_foods`, the field meant to represent only the live, in-progress anchor day. Closing the app while merely looking at a past day persisted that day's state as if it were today's — a real, pre-existing architectural gap made newly visible (not newly caused) by the previous day's fix.

Fixed (commit `0d6aeb2`): a `treatmentAnchorRef`, kept in sync wherever the anchor changes, gates the debounced save — it now only ever persists when the position being saved is the live anchor. Viewing a past day still updates local render state correctly; it just never reaches the server, consistent with those days being read-only in this view already. Also wrapped `handleCompleteDay`'s entire body in `try`/`finally` (a real defect found while investigating, though not what caused this particular incident): the re-entrancy guard added for the 5th issue had no guaranteed release, so any unexpected synchronous throw would have left it stuck `true`, silently disabling Complete Day for the rest of the session with no visible error.

**Production data corrected again** (2026-09-13): `dose_state.checked_foods`/`completed_days` reset to `{}` a second time, now that the code fix prevents them from being re-populated with a viewed-not-edited day's content. **Resolved:** Sept 12's doses were in fact given — Project Owner corrected the day via History/DayEditor (visible in a follow-up screenshot, Walnut/Peanut/Symbicort all checked), which surfaced issue #7 below.

**A seventh issue, found immediately after, from that same correction:** the Today tab kept showing "Skipped" for Sept 12 even after Project Owner had gone into History and checked the real doses. Root-caused directly against production data: the `dose_log` row for Sept 12 had `is_skipped: true` stored alongside `checked_foods` that genuinely showed both treatment foods checked — a real, previously-undiscovered bug, distinct from issues #4-6. `updateDoseLogCheckedFoods` (`lib/supabase.ts`), the trailing-edit save path used by `DayEditor.commitSave`, only ever wrote `checked_foods`, never recomputing `is_skipped`. History's calendar self-heals because it recomputes day status live from `checked_foods` (`classifyDoseLogDay`), but the Today tab's "Skipped" label reads `is_skipped` directly (via `dayRecords`/`fetchDayRecords`) rather than recomputing it — so a trailing-edit correction fixed the underlying dose data but left that one column stuck wrong forever.

Fixed (commit `5055fc8`): `commitSave` now recomputes `is_skipped` from the final draft against the entry's own treatment rows (same skip semantics already used by `handleCompleteDay` and the lazy backfill), and `updateDoseLogCheckedFoods` takes and writes it alongside `checked_foods`. **Production data swept and corrected**: found and fixed 9 total historical rows across the whole cycle (Sept 2, 4-10, 12) with this exact stale-`is_skipped`-true-but-treatment-checked inconsistency — all from every History correction Project Owner made this week — not just the one that surfaced the bug.

**Testing note, raised directly by Project Owner:** the class of bug behind issues #4-6 (async state timing, refs, a 150ms debounce) isn't covered by the existing test suite, which is pure-function-only (`lib/schedule.test.ts`, Vitest, no component/DOM harness). Verified via `tsc`/`npm test`/`npm run build` (all clean) and careful manual trace of every code path, but there is no automated regression test for this specific timing bug class — introducing one would require standing up a component-testing setup (React Testing Library + jsdom + mocked Supabase calls). Project Owner has greenlit this; not yet scoped or built — see the new "iOS App Store Publishing" entry below, where it's tracked as backlog alongside the (shelved) staging-environment idea.

All seven fixed and deployed. Project Owner UI sign-off is still owed per the standing gate rule, just not blocking for this round.

**Retrospective note for future anchor-related work:** Task 6's "safe, conservative, dated today" anchor policy (chosen under genuine historical ambiguity) turned out to have a serious latent cost — it silently defeats retroactive History correction for anything before the anchor date, and a migration's `DEFAULT now()` can re-trigger the same problem on a completely unrelated day just by being applied. If a similar anchor-reset scenario arises again, prefer reconstructing the true original anchor from `treatment_food_progress.created_at` and hand-traced `dose_log` history (as done here) over a "dated today" stopgap, or at minimum flag to Project Owner that a "dated today" anchor blocks all retroactive edits until it's corrected.

---

#### Auto-Save Daily View + Nightly Finalization ✅ Shipped and live in production (2026-09-16)
**Goal:** Remove the "Complete Day" button (and Skip Day / Skip Morning with it) entirely and replace the daily-dosing interaction model with live, per-checkbox writes plus a nightly finalization job that recomputes treatment position and Reaction Ramp state from a full `dose_log` replay.

**Motivation — real production incident, 2026-09-14:** two family members using the app around the same evening each independently pressed Complete Day from their own device's stale, un-synced local snapshot. Neither knew about the other's change. The result was two fragmented `dose_log` rows for the same real evening (one with morning items checked and evening items missing, one with only evening items) and the treatment position advancing twice for what was actually one calendar day's dosing — silently, with no error, no warning, and the earlier device's write effectively hidden by the later device's overwrite. Corrected via direct SQL against production at the time. This was diagnosed as the button model's core flaw, not a one-off race to patch — every incident this project has hit in this area (a same-device double-tap advancing position twice, a debounced save persisting a merely-viewed day as live state, a stale `is_skipped` flag surviving a correction) traces back to the same root shape: an imperative, single-shot action trusting a client-held snapshot with no server-side reconciliation against what's actually true.

**Design spec:** `docs/superpowers/specs/2026-09-14-auto-save-nightly-finalization-design.md`. **Implementation plan + full 13-task ledger:** `docs/superpowers/plans/2026-09-14-auto-save-nightly-finalization.md`, `.superpowers/sdd/progress.md`. Built in an isolated worktree (`worktree-auto-save-nightly-finalization`), all 13 tasks complete and independently reviewed clean.

**What shipped (Tasks 1-12, all independently reviewed clean):**
- `dose_log.dose_date` (real calendar-date identity, backfilled from `completed_at` via `scripts/backfill-dose-date.js`, dry-run by default) + a partial unique index (`ON dose_log (family_id, dose_date) WHERE session = 'day'`) enforcing exactly one row per family per real calendar day — replacing the old "parse `completed_at`, guess the local timezone" pattern with a plain date comparison and retiring that whole defect class as a side effect.
- Two new Postgres RPC functions: `upsert_checked_food` (the live per-key write — one atomic `INSERT ... ON CONFLICT ... DO UPDATE SET checked_foods = dose_log.checked_foods || excluded.checked_foods`, merging exactly one JSON key per tap) and `ensure_dose_log_day` (nightly finalization's gap-row creation, `DO NOTHING` on conflict). Both derive `family_id` server-side from the authenticated session, matching this codebase's existing pattern everywhere else. `schedule_snapshot` is populated on insert only in both (a real bug caught and fixed before Dev started — see Task 1's plan-review note in `.superpowers/sdd/progress.md`).
- Live per-key checkbox writes: every checkbox toggle now calls `upsertCheckedFood` directly (`handleCheckPersist` in `app/daily/page.tsx`, wired through `DailyView.tsx`'s `handleCheck`) instead of going through the old debounced whole-object `saveDoseState` save. This is what makes concurrent edits from two devices safe — two people toggling different keys are two non-conflicting Postgres-serialized writes to the same row, with no client-side read-modify-write gap for a second write to race into.
- Nightly finalization replaces the old gap-only lazy backfill: on every app load, `ensureDoseLogDay` runs for every calendar date from `cycle_start_date` through yesterday (bounded to 60 days, same cap as before) — not just detected gaps — then `treatment_food_progress` is recomputed via a fresh `recomputeFoodProgressFromHistory` full replay and Reaction Ramp step advancement is applied per day in chronological order via `finalizeDayRamp` (extracted from the old `handleCompleteDay`), gated on the same "was anything actually checked that day" rule already established this session (commit `267c681`) so a day with nothing checked can't silently advance a ramp step. This recompute is idempotent — running it from two devices within seconds of each other produces the identical result both times, because it derives the answer fresh from the full ledger rather than incrementing a cached number. That idempotency is the property that actually closes the race, not prevention of concurrent execution.
- Complete Day, `CompleteDayConfirm`, and Skip Morning all fully removed: the button, its handler chain (`handleCompleteDay`, `completingDay`/`completingDayRef` re-entrancy guard), `components/CompleteDayConfirm.tsx` (deleted outright, zero remaining importers), `saveSkipMorning`/`saveSkipLog` (`lib/supabase.ts`), and all associated prop plumbing across `app/daily/page.tsx`, `DailyView.tsx`, `EveningSection.tsx`. **Note: there was never a separate "Skip Day" to remove** — that concept was always just Complete Day pressed with nothing checked; removing Complete Day removes it by construction, not as a separate deletion.

**Two known residual risks, both traced and confirmed by implementer + reviewer independently during the build, neither fixed by this redesign (correctly out of scope — recorded here so they aren't lost):**

1. **`dose_state.checked_foods` retains its own, separate, pre-existing cross-device/cross-tab full-replace race.** `dose_state` (a different table from `dose_log`, entirely unchanged by this redesign) remains the actual hydration source for "what shows checked today" on page load, via `fetchDoseState()` — `dose_log` is never read for today's live state, only for past-day ranges. Writes still go through `saveCheckedState()`, a full-object-replace call (debounced, anchor-gated, unchanged), not the new JSONB-merge RPC. This is structurally a different bug class from the `dose_log` fragmentation race this redesign closes — confirmed against both the production incident write-up and this spec's own Architecture section, both of which are specifically about `dose_log`'s old client-side read-modify-write path, not `dose_state`. Recorded as a known, accepted carry-forward item — candidate for a future ticket if it ever causes a real incident, same treatment as other out-of-scope items logged this project.
2. **Cross-task deploy-ordering hazard — see "Deploy Sequencing" below.** The still-live OLD app (before this branch deploys) writes `dose_log` rows without `dose_date` via its existing `saveDoseLog`/`saveSkipLog`/`saveSkipMorning` paths, and Task 3's `NOT NULL` constraint is table-wide with no session filter — meaning the migration-apply step and the code-deploy step cannot be safely separated in time.

**Deploy Sequencing (recorded verbatim from the implementation plan — do not paraphrase this away):**
1. Merge this branch's code — but do **not** deploy yet, since the app will call `upsertCheckedFood`/`ensureDoseLogDay`, which require Task 3's constraint to exist.
2. Controller runs Task 2's backfill script (`--apply`) against production, verified against the real family's known history first (Task 2 Step 5).
3. Controller applies Task 3's migration (`NOT NULL` + partial unique index) to production.
4. Only then deploy this branch's code. Deploying before Step 3 would have every `upsert_checked_food`/`ensure_dose_log_day` call fail at the `ON CONFLICT` clause (no matching index yet) — fail loudly, not silently corrupt data, but still a broken app for the family until sequenced correctly.

**Critical addition to the sequencing above, not in the plan's own text but required for deploy safety:** Steps 3 and 4 must be treated as **one single tight maintenance window**, not two independently-timed steps. Task 6's review traced this precisely: the still-live OLD app (running until Step 4 actually deploys) inserts every `dose_log` row via `saveDoseLog`/`saveSkipLog`/`saveSkipMorning` — none of which populate `dose_date` — and Task 3's `NOT NULL` constraint has no session filter, so it applies to every row on the table regardless of which code path wrote it. Any gap between Step 3 (constraint applied) and Step 4 (new code actually live) means the old, still-live app fails every single dosing checkbox tap for the real family during that gap — loudly (an error, not silent corruption), but a fully broken app for as long as the gap lasts. Do not apply Step 3 and then pause, wait for a build, or do anything else time-consuming before Step 4.

**Regression pass (Task 13, this entry):** `npm test` (74/74), `npx tsc --noEmit -p .` (clean), `npm run build` (clean, 20 routes) — all clean. Repo-wide dead-reference sweep (`grep -rn "handleCompleteDay\|CompleteDayConfirm\|onCompleteDay\|completingDay\|saveSkipMorning\|saveSkipLog\|onSkipMorning" --include="*.tsx" --include="*.ts" .`) found 3 matches, not zero — all are stale code comments (`app/reaction-ramp/page.tsx`, `lib/schedule.ts` ×2) referencing the removed `handleCompleteDay` by name for historical context, never updated when Task 10 deleted the function. Not a functional defect (no dead code executes; nothing calls a removed symbol) — recorded as a Minor, non-blocking cleanup item for a future pass, not fixed here per this task's explicit "keep code untouched" scope.

**Final whole-branch review (2026-09-15, opus-tier) found 3 Critical cross-task defects no single task's reviewer could see in isolation** — the core JSONB-merge mechanism itself was independently confirmed sound, but:
- **C1:** Task 10 deleted the only code that reset `dose_state.checked_foods` on day rollover. Every day after the first, the family would open the app to yesterday's boxes already ticked — already-checked boxes never get tapped, so Task 9's live-write path never fires for that day.
- **C2:** `ensure_dose_log_day`'s gap-fill stamped `completed_at = now()` regardless of the calendar day represented, so `HistoryCalendar.tsx` (still keying off `completedAt`, not the already-available `doseDate`) collapsed every backfilled day onto today's cell, uneditable.
- **C3:** same root cause as C2 — `recomputeFoodProgressFromHistory`'s anchor-gate could be defeated for a pre-anchor backfilled day once trailing-edited, letting a food's position advance past its anchor (the exact defect class the earlier Recompute Anchor Fix ticket was built to prevent).

All three fixed (commits `606da86`..`e4c17df`) and independently re-verified closed by a second opus-tier review pass, which surfaced one further narrow issue (**I-A**): the C2/C3 fix's noon-UTC gap-fill stamp has an inverse edge case specifically on the calendar day a food's tracking anchor is set — reachable on literal day 1 of real use. A first fix attempt was correctly rejected by its own implementer (the design couldn't structurally distinguish a real same-day tap from a synthetic gap-fill stamp); the corrected design (`isSyntheticGapTimestamp`, detecting the exact untouched noon-UTC instant) was independently re-reviewed and confirmed sound — the reviewer specifically hunted for the same class of hole that sank the first attempt and could not find one. One test-only timezone-fragility issue in the new regression test (fixed, commit `9c2a715`, verified passing under Tokyo/UTC+9 and Kiritimati/UTC+14). Full ledger: `.superpowers/sdd/progress.md`.

**Merged to `main`** (fast-forward, `9c2a715`) — Project Owner explicitly chose to merge despite the standing UI-sign-off flag being raised for this ticket ("this changes core dosing-recording behavior, requires sign-off regardless of review status"); that explicit choice, made with the flag raised, is the sign-off for this round.

**Production deploy sequence executed 2026-09-16, with one significant unplanned discovery.** Read-only inspection ahead of the backfill (via direct Supabase queries, not the Node script — this worktree has no `.env.local` by design) found **127 distinct dates with duplicate `session='day'` rows** — including single dates with 123 and 153 rows, all sharing one exact bulk-insert timestamp with empty `checked_foods` — spanning `2026-05-26` through `2026-08-31`, entirely predating the current cycle's `2026-09-01` start. Confirmed by Project Owner as dev/test artifact data, not real usage. Per Project Owner's explicit decision, resolved with a simpler bar than forensic row-by-row triage: **everything before `cycle_start_date` is safe to discard wholesale** (single-user app; only the current cycle needs to stay correct). Deleted 513 pre-cycle `dose_log` rows + 2 stray `morning`-session rows, leaving exactly 14 real `day` rows (2026-09-01 through 2026-09-14, one per calendar day, zero collisions). Separately found and removed one **entirely distinct stray test account** (`family_id b0b3ded9-f4c4-45d8-b53c-3b41b7be719d`) with a full row footprint across `families`/`profiles`/`schedules`/`dose_state`/`dose_log`/`treatment_food_progress` (1 row each, 2 in `treatment_food_progress`) — removed per Project Owner's explicit "only my family should have non-test prod data" instruction. `auth.users` not touched either way.

All three migrations then applied to production directly (`20260914_dose_log_dose_date`, `20260915_dose_log_dose_date_constraint`, `20260916_dose_log_checkbox_rpc`) — the last one required manual application via the Supabase SQL Editor since Auto Mode's classifier blocked `CREATE FUNCTION` DDL through the MCP tool even after explicit user confirmation (a session-level permission gate, not something that can be approved mid-conversation). Verified post-apply: both RPC functions exist with `SECURITY INVOKER` (not `DEFINER`) and correct arg counts; the partial unique index holds with zero collisions. Code then pushed to `origin/main` (`b2940d7..9c2a715`), triggering Vercel's auto-deploy — no gap between the constraint landing and the new code going live, per the tight-maintenance-window requirement above.

**RLS on `dose_log` (residual risk item, previously flagged as genuinely unverifiable) — substantially, though not completely, resolved.** Direct inspection of `pg_policies` (not available from a static diff, only from a live connection) found real INSERT/UPDATE/SELECT policies on `dose_log`, all keying on `family_id = (SELECT profiles.family_id FROM profiles WHERE profiles.id = auth.uid())` — structurally compatible with `upsert_checked_food`'s `ON CONFLICT ... DO UPDATE` (the UPDATE policy's absent `WITH CHECK` defaults to its `USING` expression, and `family_id` is never changed by the update). This is real evidence from the actual policies, not inference — but it is still static analysis, not a live authenticated test call under a real user session, so treat this as strong-but-not-final confirmation.

**One residual risk from the original build (item 1 above, `dose_state.checked_foods`'s cross-device race) remains open and un-addressed — genuinely out of scope, unchanged by everything above.**

---

#### iOS App Store Publishing 📋 Active — brainstorm in progress (2026-09-13)
**Goal:** Get Tip Pal published on the iOS App Store. Project Owner's explicit next priority after the Trailing Edit Redesign ticket closed.

**Status:** Decomposed via brainstorm into 3 independent pieces (each gets its own spec → plan → build cycle): (1) prod/staging environment split, (2) iOS App Store publishing prep itself, (3) component-testing infrastructure. Sequencing and scope decided so far; no implementation plan written yet for any of the three.

**Decisions locked this session:**
- **Staging/prod environment split — shelved, not a blocker.** Investigated cost first: the Supabase org (`Shipyard`, free plan) allows 2 active free projects, one is already in use (`Tip Pal`), so a second free project for staging is genuinely available at $0 (only caveat: free projects auto-pause after ~7 days of low activity, one-click resume, 90-day restore window). Despite that, Project Owner's explicit call: not important right now — App Store submission is the priority, and a full environment split is a schema/migration safety net for later, not a submission requirement. **Deferred to Phase 5+ backlog**, revisit before the next risky production migration rather than before App Store submission.
- **What actually IS required for App Store submission, clarified this session:** Apple App Review needs a working demo/no-real-data account to log in and evaluate the app (per App Review Guidelines) — the existing `daniel.behrman+test1@gmail.com` pattern (isolated via RLS in the same production project, see Test Accounts) already covers this; no new infrastructure needed for that specific requirement. TestFlight (Apple's beta-distribution mechanism) is orthogonal to this — it controls who can install a pre-release build, not what backend that build talks to.
- **A real, pre-existing risk surfaced during this investigation:** the native build (`scripts/build-native.js`) hardcodes `NEXT_PUBLIC_API_BASE_URL: "https://tippal.behrman.dev"` (production) for every Capacitor build, and the static-exported client bundle bakes in whatever `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY` were in `.env.local` at build time — meaning any iOS build produced today, including one submitted to Apple for review, talks directly to the real family's production data. Needs resolving as part of the App Store publishing plan (at minimum: confirm what account Apple reviewers will use and that it's safe), independent of whether a full staging environment exists.
- **Component-testing infrastructure (React Testing Library or similar) — greenlit, not yet scoped.** Motivated by this week's async/debounce-timing bug class (issues #4-6 above), which the current pure-function-only test suite (Vitest, `lib/schedule.test.ts`) can't reach. Independent of the other two pieces; can proceed on its own timeline.

**Not yet done:** brainstorm for the App Store publishing piece itself (Capacitor build/signing config, App Store Connect listing, demo-account safety, TestFlight setup) — this is the next step once resumed.

---

#### Today Tab Date-Keyed Navigation 🔧 In progress (2026-09-24) — fixes TestFlight skipped-day bug
**PM ticket.**
- **Goal:** The Today tab shows each past day exactly as History and DayEditor do — the same `dose_log` row, found by date.
- **Acceptance criteria:** (1) The back arrow steps through calendar days, up to 10 back and never before `cycle_start_date`. (2) For each past day, the date label, the checkmarks and the "Tap to edit" DayEditor all come from that date's `dose_log` row. (3) A skipped day (no treatment food checked, per History's `classifyDoseLogDay` = `treatment-missed`) shows its real date plus "Skipped · Tap to edit", and only the checks actually recorded that day. (4) Two days that share a treatment position each show their own checks. (5) Forward from today shows one "Upcoming" preview (anchor + 1, "Week X · Day Y", nothing checked, locked); no further forward. (6) Navigating never changes today's in-progress checks.
- **Constraints:** No change to `dose_log` writes, nightly finalization, recompute, DayEditor or History. UI change — requires Project Owner sign-off.
- **Definition of done:** Reviewer pass, QA pass (all scenarios in the plan), Project Owner UI sign-off, merged and deployed.

**Decisions (Project Owner, 2026-09-24):** back arrow steps through calendar days, not treatment positions; forward arrow keeps a one-step "Upcoming" preview of the next treatment day.

**Root cause:** see the Carry Forward row for the skipped-day bug. **Plan (Dev contract):** `plans/PHASE-4-TODAY-DATE-NAV.md` — 2 tasks: a pure `resolveDayView`/`dayNavBounds` helper with regression tests built from the real production rows, then wiring into `DailyView`/`app/daily/page.tsx` and deleting the position-keyed `dayRecords`/`completedPositions`/`fetchDayRecords`/`fetchCompletedPositions`/`DayRecord` code. Past days also render with that day's own schedule snapshot and treatment week, without today's per-food progress or ramp overrides (same as DayEditor).

---

#### Native Push Notifications (via Capacitor)
**Goal:** Replace web push with native iOS/Android push for more reliable delivery.

**Confirmed 2026-09-23: explicitly out of scope for v1.0 App Store submission.** Ships as the first post-launch release (v1.1) instead of gating App Store submission on another Capacitor build/signing cycle. Not a bug, not a regression — a scoping decision.

Key spec: TBD — depends on Capacitor wrapper from Phase 3.

---

## Phase 5+ — Backlog
> Valid, not yet scheduled.

- Household invite flow (replace manual account setup)
- Appointment buffer enforcement (warn if behind on dosing relative to appointment date)
- Skip conditions surfaced in UI (fever, antibiotics, dental work, appointment day)
- Cycle history view (browse archived food cycles)
- Reaction reporting
- Sourcing reminders (source specialty foods 4+ weeks before appointment)
- Multi-child support (single account, multiple children)
- **Digital Food Passport (P2):** Stamp-style UI for each food cleared at a challenge visit. "Cleared" = introduced at challenge and graduated to maintenance — sourced from plan of care parse, not dose log. Visual progress artifact for a multi-year program.
- **Appointment day copy bug (P1, stable/maintenance):** Appointment day card shows "Today is Visit [N]" — stale since the new visit number isn't known until the new plan of care is parsed. Fix: show "Today is an appointment day" with no visit number. Copy change only, no data model changes.
- **Prod/staging Supabase environment split (deferred 2026-09-13):** a second free Supabase project (org already has headroom — 2 active free projects allowed, 1 in use) as a safe rehearsal space for schema/migration changes, so a risky migration is never tried against the real family's data first. Explicitly not a blocker for App Store submission — see "iOS App Store Publishing" above. Revisit before the next migration of that risk class.
- **Weekly Maintenance Foods tracker (Phase 4, decided 2026-10-13/14, repeat-give prompt added 2026-10-17, Slice 1 per-food weekly targets decided 2026-11-19, spec: `docs/superpowers/specs/2026-10-13-weekly-foods-tracker-design.md`)**
  - **Goal:** Log weekly-section foods on any day of the treatment week, each against its own weekly target (Slice 1: maintenance foods only, track but never block).
  - **Acceptance criteria:**
    1. When the schedule has weekly foods, every day's Morning section shows a "Weekly maintenance foods" row, collapsed by default and expandable.
    2. Each weekly food and weekly group has a "given today" checkbox, saved to that day's `dose_log.checked_foods` as `morning-weekly-<name>`.
    3. CHANGED 2026-11-19. The header shows a read-only badge "N of M done" (N foods at target, M foods with a target), with no checkbox shape. It shows done when every targeted food is at target. With no targeted foods it reads "No weekly targets".
    4. CHANGED 2026-11-19. Target 1 rows show a "Given <weekday>" tag and a done tint once the target is met. A give checked today also counts, and today's box shows it checked. Rows with a target above 1 also show "2 of 3 this week", with the tint at target. The tint differs by luminance, not just hue.
    5. Unchecking removes only that day's give.
    6. The week is the run of `dose_log` rows sharing one treatment week number within the cycle. Treatment Day 1 starts a new week, and a frozen position stretches it.
    7. CHANGED 2026-11-19. A weekly group tap records today's give, silently, for members below target and not checked today. If there are none and some member is checked today, it removes today's gives, silently. Otherwise (every member at target on other days, none today) it shows the criterion 11 confirmation, listing the union of weekdays any member was given on other days, sorted, no duplicates. Record writes today's give for every member. Cancel writes nothing. A member tapped inside the group behaves like a single food.
    8. Past days are editable in DayEditor and count toward their week.
    9. CHANGED 2026-11-19. Weekly-section foods never affect displayed status, position or buffer.
    10. If the week's rows fail to load, the section shows "Couldn't load this week". Checks then write without a prompt, and no badge or behind marker shows.
    11. CHANGED 2026-11-19. Tapping to add a give opens "Already given Sun, Tue. Record another?" only when the food's count on other days is at least its target. Below target it records silently. Record writes today's give; Cancel writes nothing. Unchecking never prompts. A food with no target never prompts. The Today tab and DayEditor behave the same.
    12. The confirmation follows the History delete sheet pattern, not `window.confirm`: bottom-anchored, safe-area padding, buttons at least 44px, alert dialog labelled by its message, focus moves in and back, Escape and background tap cancel.
    13. Weekly maintenance foods are tracked against a per-food weekly target (default 1) per cycle week, not calendar week.
    14. All treatment foods must be given for a day to advance.
    15. If only some treatment foods are given, the day does not advance and buffer follows the most-behind treatment food. All treatment foods must be given at least 7 days before an appointment.
    16. Maintenance foods (daily or weekly) never block or cause advancement.
    17. Medicines never block or cause advancement.
    18. NEW 2026-11-19. The parser keeps each weekly-section food's header. "Weekly" means target 1, "N / Week" (and variants) means target N. Max and cycle-day cadences are stored and treated as ad hoc. An unrecognized or missing header is stored as ad hoc, never dropped and never folded into Daily, and is flagged on Edit Foods for review.
    19. NEW 2026-11-19. Edit Foods shows each weekly food's target as "Times per week" (blank = ad hoc). A flagged food shows the header from the notes and a "Looks right" button; changing the target or tapping it clears the flag.
    20. NEW 2026-11-19. On the Today tab, a targeted food whose slack is below 0 (days left in the week minus gives still needed) shows a behind marker: an icon plus a text label, luminance-distinct, never color alone. No pop-up.
    21. NEW 2026-11-19. The reaction-ramp day counter ignores `morning-weekly-*` keys. Every other key still counts.
    22. NEW 2026-11-19. Gives are looked up by food name regardless of key prefix (`morning-weekly-`, `morning-`, `evening-`). Medication keys never count, and a day counts once.
    23. NEW 2026-11-30. Any maintenance food (daily, weekly, recommended) can move between maintenance sections by two paths, and both must exist: (a) a visit re-parse, where the notes decide the section with no manual edit; (b) a manual move on Edit Foods: choose a food, then Daily, Weekly (with times per week) or Recommended.
    24. NEW 2026-11-30. Moves never reset the cycle, the week, position, buffer or logged gives. Gives stay counted by food name.
    25. NEW 2026-11-30. Treatment foods are out of scope for moves.
    26. NEW 2026-11-30. Re-parse versus hand edits: the notes win on parsed fields, and the user sees a diff before saving. Hand-set targets that would change are listed in that diff.
  - **Finding 2026-11-30 (criteria 23 to 26):** the existing Settings → Re-parse schedule is the New Cycle flow (`components/NewCycleFlow.tsx`, `archiveAndStartNewCycle`): it resets dose_state to W1D1, cycle start to today, skip count, the reaction ramp, Recommended counts and treatment progress. It cannot serve as path 23a. Past days keep their status after a move (every dose_log row carries a schedule snapshot), except the day of the move, which is judged by the snapshot taken before the move. Recommended gives live in `dose_state.recommended_food_counts`, not in dose_log keys, so moves into or out of Recommended do not carry gives today.
  - **Decisions 2026-11-30, second round (Project Owner):** build 4 is the release that gets 3 / Week running, through the existing Settings → Re-parse schedule (accepting its cycle reset; positions re-entered on the Starting positions step). Slice 2 (Tasks 18 to 23) stays in scope for build 5, after Project Owner tries build 4. D1 to D5 approved as recommended, with the D3 safeguard that a section absent from the notes leaves that section unchanged, never removed. The appointment date is entered by hand in the existing flow and is not part of the visit update. On-device testing on the live family account is approved (data loss accepted); the test-account-only rule is lifted for this ticket. No push and no build number bump until Project Owner reports on build 4.
  - **Decisions 2026-11-30 (Project Owner):**
    - Decision 13 (group tint and behind text): approved. Decision 14 (behind pill): pending Project Owner's on-device look.
    - Criterion 18 extended: `parseCadenceText` also recognizes "N x weekly", "N times weekly", "N/wk", "N days a week" and "N days per week" (N 1 to 7) as target N. Unrecognized headers are still flagged. ("Up to N" keeps its existing forms only.)
    - Known limitation (accepted): the New Cycle review does not flag a weekly food whose target changed between plans (no CHANGED badge for cadence).
    - Accepted: Edit Foods shows "Up to N" and "Days 1, 4" foods with a blank Times per week field. Saving without touching such a food keeps its stored cadence; typing into the field replaces it, and an edit is persisted only on Save (tests in `lib/editFoods.cadence.test.ts`).
  - **Slice 2a, Bugs A and B (Project Owner, 2026-12-04; spec `docs/superpowers/specs/2026-12-04-upcoming-visit-and-group-sections-design.md`; plan Tasks 24 to 30; built 2026-12-05, Reviewer and QA passed, awaiting UI sign-off):**
    27. NEW 2026-12-04. The visit number is a text field in Settings next to the appointment date. Default: the number from the parsed notes if present; otherwise the previous cycle's number plus one (numeric values only); otherwise blank. Free text is accepted (Tolerance Visit N, Remission Visit N, Annual Remission Visits). Every label says it is the upcoming visit.
    28. NEW 2026-12-04. On Re-parse and New Cycle, a group is kept only if every member is still present and all are in the same section; otherwise it is deleted and the review screen says so ("group X was removed because its foods are now in different sections; recreate it if you want it").
    29. NEW 2026-12-04. A group whose members span daily and weekly never renders in two sections. Past days are unaffected (dose_log snapshots).
    30. NEW 2026-12-04. The fix makes no new writes to dose_state, treatment_food_progress, the ramp or dose_log.
    - **Decisions 2026-12-05 (Project Owner):** DA1 changed: Re-parse and New Cycle both reset the cycle, so both use one visit rule: (1) the number from an explicit next-visit line, (2) otherwise the stored number plus one, numbers only ("11" or "Visit 11" gives 12; Tolerance, Remission and Annual names get no plus one), (3) otherwise blank. "Keep the stored number" applies only to the future non-resetting "Update from visit notes" flow (Slice 2 Task 22). The review card says where the number came from; Settings is the correction path. DA2 approved: only the explicit next-visit line counts; the parser handles "Next visit: (Visit #12)", "Visit 12", "12" and text names such as "Tolerance Visit 1", with tests for each. DB1 approved: exact names; a dropped group is named on the review screen. DB2 approved (a list draws a group only when all its members are in that list). DB4 approved as a known limitation (see Carry Forward). DB5 (Settings blocks mixed groups) in scope. Order: Slice 2a ships alone as build 6; Slice 2 (Tasks 18 to 23) follows as build 7, and its Tasks 20 and 22 reuse `pruneGroups` and `resolveUpcomingVisit`. Task 30 drops the real-PDF parse; the on-phone check on the live account stops at the Re-parse review screen and never taps Confirm. The existing Re-parse and New Cycle reset behavior is not changed.
  - **Constraints / non-goals:** No schema migration (cadence lives in `schedules.parsed_data`). Groups are all weekly or all daily. "Given" is binary per food per day. No change to position, buffer or nightly finalization logic. Treatment-food cadence is not built (see the future phase entry below).
  - **Definition of done:** Unit tests pass for the week window, weekly status, `classifyDoseLogDay`, `buildMorningItems`, the trailing-edit Save case, the repeat-give prompt rules, `parseCadenceText`, `getWeeklyFoodCadence`, `countsTowardRampDay`, and the hard rules (criteria 14 to 17, including a behind 3 / week food not blocking advance). QA covers every permutation in the spec. Reviewer and QA pass. The 11/16 notes parse as expected on the test family. Project Owner UI sign-off received. Deployed to production.
- **Weekday assignment for non-daily foods (Project Owner, 2026-12-08; DEFERRED 2026-12-08: backlog, not scheduled, blocks nothing; not built):**
  - **Goal:** a non-daily food can be given fixed weekdays (for example 3 / Week on Mon, Wed, Fri; Weekly on Sunday), so it shows in the day's normal list on those days instead of only in the weekly row. Set food by food.
  - **Acceptance criteria:**
    W1. On Edit Foods, each weekly-section maintenance food with a numeric target has an "Assigned days" picker (Mon to Sun). A food with no target (ad hoc) has no picker.
    W2. The number of days picked must equal the food's target (3 / Week needs exactly 3 days, Weekly exactly 1). Save is blocked with the reason in words until it matches. Clearing all days returns the food to today's behavior.
    W3. On an assigned weekday, the food appears in that day's main Morning list with its normal checkbox. On every other day it stays in the weekly row exactly as it works today (collapsed, expandable, checkable).
    W4. Checking the food on a non-assigned day (a missed dose or getting ahead) works as today and counts toward the weekly target. The repeat-give prompt (criteria 7 and 11) and the behind marker (criterion 20) behave as today.
    W5. A missed assigned day is not carried over or rescheduled. The food stays checkable in the weekly row on later days, and the existing behind marker shows when slack is below 0. No new pop-up.
    W6. Foods without assigned days behave exactly as today. Existing families see no change until they assign days.
    W7. Re-parse and New Cycle keep a food's assigned days when its name and target are unchanged. If the target changes or the food is removed, its days are cleared and the review screen lists it. The parser never assigns days.
    W8. Assigned days never affect position, buffer, advancement, nightly finalization or the reaction ramp. Weekly foods still never block (criteria 9, 16).
    W9. Past days: DayEditor and History show a food in the section it had on that date, using the assignment saved at the time; changing days later does not rewrite past days.
    W10. The "Weekly maintenance foods" label is renamed to "Non-daily foods" everywhere it appears (Today, DayEditor, Edit Foods, privacy and help text if any). Copy only; can ship on its own before the rest of this entry.
  - **Decisions 2026-12-08 (Project Owner):**
    OD1. The section is named "Non-daily foods".
    OD2. MVP stays scoped. Assigning days is not a blocker and is deferred. Until it is built, non-daily foods stay exactly as today: shown every day in the weekly row, each with its own counter, ad hoc foods included. Recommended foods (3-5x) and foods in a group were never in this entry's scope.
  - **Constraints / non-goals:** calendar weekdays only (no rolling patterns such as every other day, no treatment-day numbers). Assignment is stored beside the cadence in `schedules.parsed_data`, no schema migration (Architect decides the shape and how W9 snapshots it). Food by food only. No carry-over of missed days. No change to the parser, push reminders, position, buffer or logged data. Treatment foods out of scope.
  - **Future, not this pass:** assign a whole group of same-frequency foods to one set of days in one step (for example all 3 / Week foods on Mon, Wed, Fri); carry-over of missed assigned days, only after provider guidance on missed doses.
  - **Definition of done:** unit tests for the picker rules (W2), section placement by weekday (W3), non-assigned check-off and target counting (W4), no carry-over (W5), unchanged behavior with no days assigned (W6), re-parse keep and clear (W7) and hard rules (W8); QA covers every weekday, a week-boundary case, and a grouped food. Reviewer and QA pass. Project Owner UI sign-off on a real phone. Deployed to production.
- **ESLint setup, housekeeping (Project Owner, 2026-12-09; DEFERRED: do after build 6 ships; not started):**
  - **Request:** migrate the ESLint config to the format the installed ESLint expects, keeping the same rules; run lint; fix only trivial issues (unused imports, formatting); report everything else without changing it; tests, typecheck and production build pass; commit locally, no push. No behavior changes.
  - **Correction (2026-12-09):** the earlier report that "the config file is in an old format" was wrong. The repo has no ESLint config in any format, ESLint is not in package.json, and there is no `lint` script. The error seen came from `npx eslint` fetching the latest ESLint, finding no config, and printing its standard "migrate from .eslintrc" message.
  - **Decision 2026-12-09 (Project Owner):** use Next's recommended rules: the `next/core-web-vitals` config with its TypeScript rules, in the flat config format (`eslint.config.mjs`). No custom rules. Add `eslint` and `eslint-config-next` as dev dependencies and a `lint` script.
  - **Steps, only after build 6 has shipped:** run lint; fix only trivial findings (unused imports, formatting); list everything else in the report without changing it. Anything flagged in a security-relevant file (`lib/planFilter.ts`, `lib/server/*`, `app/api/*`) is reported, never changed, even if trivial. Then run the tests, typecheck and the production build. Commit locally. Do not push.
- **Weekly cadence, future phase (Project Owner, 2026-11-19, not built):** treatment-food cadence, where a treatment week stays open until N gives land; each day past day 7 that the week is open costs 1 buffer day, including the day the last give lands; the warning appears when slack goes negative, before buffer is spent; a missed-dose pop-up; Recommended foods "3-5x" stored as min and max.
- **Font size setting (Project Owner, 2026-12-05, not built):**
  - **Goal:** the user can increase the app's text size in Settings. Screens stay zoom-locked (the zoom-lock requirement from the zoom-on-edit bug is unchanged).
  - **Acceptance criteria:**
    1. Settings has a text size control with at least Default and Larger options, saved per user and applied on every screen.
    2. It scales text in the app's own layout. It must not use browser or page zoom, and pinch zoom stays off.
    3. No text, number, date, select or textarea input is ever below 16px at any setting.
    4. At the largest setting, no screen clips or hides content, and bottom buttons and the confirmation sheet stay fully visible and tappable (44px minimum targets).
    5. The setting survives sign-out, app restart and a new TestFlight build.
  - **Constraints:** no change to doses, position, buffer or logged data. The Architect decides whether to scale text with the app's own setting or follow the iPhone's system text size, and presents both with trade-offs before planning.
  - **Definition of done:** unit and source checks pass, QA covers every screen at every size, Reviewer and QA pass, Project Owner UI sign-off on a real phone.
- **Build 6 Beta (Project Owner, 2026-12-05; plan `plans/BUILD-6-BETA.md`, Tasks 31 to 44; run without plan sign-off for this run only, decisions logged in the plan):**
  - **Goal:** one beta-ready build 6.
  - **Scope:** A. Slice 2a plus the visit load-failure fix (if the stored visit fails to load, Confirm leaves it unchanged). B. Task 31: zoom locked on every screen, every input at least 16px, no page panning. C. Sign-out reachable from every screen; unverified email shows a clear message; login does not scroll. D. Privacy: (1) no family data readable without sign-in; (2) a user cannot change their family; (3) parse and photo upload require sign-in, uploads only to own family, parse rate limited; (4) photos private; (5) child name and photo optional and removable, every screen and reminder works without them; (6) only recognised food, medication and next-visit content leaves the device, identifiers removed, no sections found shows an error, sends nothing and offers manual entry, appointment date kept; (7) preview with Send and Cancel before every parse; (8) AI consent naming Anthropic at sign-up and before first parse (Task 64, 2026-12-14: now asked only when a parse starts, not at sign-up or on Today), stored with timestamp and text version, existing users re-prompted, declining leaves the app usable; (9) add foods and medications by hand, including on a new account with no parse; (10) pasted text never stored or logged, only known schedule fields saved; (11) paste instructions ask for food, medication and next-visit parts only, no patient info; (12) Delete Account in Settings removes the auth user, all data and photos; (13) privacy page matches `docs/privacy-policy-draft.md` without its draft note and checklist, linked from home and login, with a list of statements the app does not satisfy; (14) no child's name in UI text, iOS photo picker cannot crash on permissions.
  - **Hard limits:** no push, merge, deploy, upload, key rotation, or production database or storage change. Migrations tested away from production or marked untested.
  - **Definition of done:** tests include a fake clinic note with name, DOB, record ID, address, phone and provider names, proving none reach the outgoing request; Reviewer and QA pass; Project Owner UI sign-off.
- **Past-week weekly food adherence is not visible in History.** (Tracked gap from Weekly Maintenance Foods tracker, 2026-10-14. Not built.)
- **Parsing screen UX improvement (flagged 2026-09-18):** users get confused about how to input a plan of care. Needs examples/guidance on the parsing screen showing what a valid plan-of-care paste looks like.

---

## Execution Notes

**Core promise:** Open the app, know exactly what to give, check it off. If that's fast and clear, the concept is validated.

**Stakes context:** This manages active medical treatment for a 5-year-old in a food allergy tolerance induction program. Wrong doses or wrong week progression can set back treatment by weeks and require rebooking travel to the treating clinic. The UI must be calm, clear, and unambiguous — it is used at 6am and 9pm by tired parents.

**CAPPED foods:** Exact doses — no more, no less. Must be visually labeled in all views.

**Seeds:** All seeds must show a "crush/chop before serving" note inline. Medical requirement.

**Denatured vs. uncooked dairy:** These are clinically distinct. Denatured = boiled 3 minutes. Uncooked = never heated. The parser must preserve this distinction — they are not interchangeable and swapping them is a medical error.

**Timing rules (informational only, not enforced):** Treatment foods at least 4 hours after morning maintenance. Multiple treatment foods spaced 15 min apart. Followed by 1-hour rest — no exercise, showers, or sleeping.

**Weekly foods:** Shown every day in a collapsible "Weekly maintenance foods" row in the morning section; tracked per treatment week (see Weekly Maintenance Foods tracker).

**Branding:** App header displays "[Child Name]'s Tip Pal" — child's first name, not family name.

**7-day minimum rule:** Plan of care requires at least 7 days on the final week's dose before the next clinic challenge. Informational only — not enforced by the app.

**Skip conditions (informational only, not enforced):**
- Fever over 100.4°F
- First 24 hours after starting antibiotics
- First 24 hours after losing a tooth, dental work, or cuts in the mouth
- Appointment day: skip maintenance and treatment foods, still give daily medications and SLIT

**Visit progression:** Launch Visit → Visit 1 → ... → Visit 20 → Tolerance Visit 1 → Tolerance Visit 2 → Remission Visit 1 → Annual Remission Visits.

**Sourcing lead time:** Specialty foods (camel milk, mare milk) require 4+ weeks to source. Informational only — app does not track sourcing.

**Competitive context:** Tolerance Tracker 2 launched January 2026. Closed source, ~$9.99/month. Does not have AI-powered schedule parsing. Tip Pal differentiates on: free, open source, AI parsing, no subscription.

---

## Project Configuration
- **Project Name:** tip-pal (repo) / Tip Pal (product name)
- **URL:** tippal.behrman.dev
- **Stack:** Next.js, Supabase, Vercel, Anthropic Claude API, Capacitor (Phase 3+)
- **Key Ports / IPs:** N/A
- **Ground Rules:** No scope beyond features listed. All architectural decisions locked by Architect before Dev starts. UI components require Dan sign-off regardless of QA status.
- **Claude Code context error:** `/clear` and `/model` alone do not resolve the 1M context error — a full terminal restart is required. Documented in CLAUDE.md.
- **Avoid loading large HTML files into Claude Code context** — test against live Vercel deployment (tippal.behrman.dev) rather than locally.

---

## Status History (archived)
Previous `## Current Status` block, archived verbatim on 2026-10-14 when the block was replaced. Kept because it is the only record of the decisions and dogfooding notes below.

Phase: Phase 4 — Engagement — Reaction Ramp complete (Project Owner UI sign-off received 2026-09-01). Travel Day Buffer complete (Project Owner UI sign-off pending). Dogfooding bug found 2026-09-03 (Today tab back-arrow doesn't advance position) triggered a proper redesign, now complete: History Calendar + Unified Day Editing, all 8 tasks + whole-branch review (2 rounds) done as of 2026-09-05. A re-parse against production (2026-09-08) surfaced a deeper architectural issue in the same position/floor/backfill subsystem — "Trailing Edit Redesign + Re-parse Redemotion" (Phase 4), which also folded in the 3 New Food Cycle flow bugs (Phase 3.5 F8) found the same session, merged to `main` and live in production 2026-09-11, and stayed under active dogfooding-driven fixes through 2026-09-13 (7 issues total found and fixed from real production use post-merge, see the Phase 4 ticket entry). A real production concurrency incident on 2026-09-14 (two family members' near-simultaneous Complete Day taps fragmenting `dose_log` rows and double-advancing treatment position) triggered a full redesign of the daily-dosing interaction model — **"Auto-Save Daily View + Nightly Finalization" (Phase 4), now shipped and live in production as of 2026-09-16** (all 13 tasks done, final whole-branch review found and fixed 3 further Critical cross-task defects plus one narrow follow-on edge case, all independently re-verified closed; merged to `main`, production migrations applied, and deployed — see the Phase 4 ticket entry for full detail). Project Owner's next priority, now that this ticket closes, is **publishing on the iOS App Store** (Phase 3 F7) — a brainstorm decomposed this into environment split (shelved, not a blocker), the App Store publishing work itself (not yet brainstormed), and component-testing infrastructure (greenlit, not yet scoped); see "iOS App Store Publishing" under Phase 4. Remaining Phase 4 backlog (Milestone Email, Emergency Medication Expiry Tracker, Native Push Notifications) stays queued behind that. Travel Day Buffer sign-off is still pending separately.
Mode: Active Build
Last Updated: 2026-09-24
Blocker: None. One residual risk carried forward from an earlier ticket's build, correctly out of scope and unaddressed: `dose_state.checked_foods` retains its own pre-existing, unrelated cross-device/cross-tab full-replace race (different table, different bug class from the `dose_log` fragmentation race the Auto-Save/Nightly Finalization ticket closed) — candidate for a future ticket if it ever causes a real incident.
Next Action: **App is approved and live on TestFlight as of 2026-09-19** — Jenna is testing on build 3 (the first build with working sign-in; builds 1-2 had the empty-credential bug). Project Owner's stated priority now is closing out the pre-launch punch list below before public App Store submission. Four new bugs were found via TestFlight dogfooding and must be triaged (PM ticket → Architect → Dev → Reviewer → QA) before submission, in this order:
1. **Skipped-day display inconsistency (highest priority — data-integrity-adjacent):** when a day was skipped, the Today tab shows all foods as checked, but History and the DayEditor both show the day correctly (accurate checks, empty for unchecked foods). Three views of the same `dose_log` row disagreeing means Today's view is very likely reading from a stale/wrong source instead of recomputing live — same defect *class* (not confirmed same root cause) as the `dose_state.checked_foods` vs `dose_log` gaps already fixed once this project (Auto-Save Daily View ticket, "issue #7" and related). Needs Architect investigation to confirm which view is the source of truth before Dev touches any of the three.
2. **Sign-out unreachable from the schedule-parsing screen** (and possibly other screens) — found during TestFlight demo-account setup 2026-09-18. Dan wants sign-out reachable from every screen.
3. **Sign-in on an unverified email shows a generic "wrong credentials" error** instead of telling the user their email needs verification — found during the same 2026-09-18 session. Will generate false "can't log in" reports once public sign-ups start.
4. **Login screen scrolls on load, showing blank space below the form** — should render static with no scroll. Minor UX fix, no architecture question, just needs a repro (device/screen size, cold start vs. every load) before Dev picks it up.

**Confirmed decision (2026-09-23): v1.0 launches on the App Store without native push/reminders.** Reminders ship as the first post-launch release (v1.1) — see Native Push Notifications entry under Phase 4. This was an open question, not a bug; resolved to avoid tying App Store submission to another build/signing cycle.

Historical note, superseded by the above: Blocker: None. **Merged and deployed to production 2026-09-11** — Project Owner explicitly authorized merging directly to `main` without the standing UI-sign-off gate for this round ("we are only people using it and its not in sync at all right now so its fine for this time"). `worktree-trailing-edit-redesign` fast-forward-merged into `main` (`cde1acd`), pushed to `origin/main`, Vercel production deploy confirmed READY at `tip-pal.vercel.app`/`tippal.behrman.dev`. The deferred `floor_week`/`floor_day` DROP COLUMN migration was applied after confirming the new code was live, verified gone via `information_schema.columns`. **7 real bugs then surfaced from actual post-merge production use across 2026-09-11 through 2026-09-13, all found by direct investigation (production data queries, and — for the hardest one — Supabase's own request logs) and all fixed same-day each time** — cycle_start_date corruption, an anchor dated "today" that silently blocked retroactive corrections, a Settings badge bug, a stale local-cache bug in Today-tab navigation, a Complete Day double-tap race, a debounced-save race that persisted a merely-viewed day as live state, and a stale `is_skipped` column DayEditor never recomputed. Full root-cause detail, fixes, and a retrospective note for each: see the Phase 4 "Trailing Edit Redesign" ticket entry. No further production database changes are pending for this ticket as of 2026-09-13. Project Owner has now moved to iOS App Store publishing as the next priority — see "iOS App Store Publishing" under Phase 4; brainstorm in progress, no implementation started. History Calendar + Unified Day Editing (`plans/DOGFOODING-HISTORY-CALENDAR.md`) — all 8 tasks complete, each independently reviewed clean. Three genuine bugs were found and fixed in the plan's own reference code during implementation (not implementer error), all the same defect class (UTC-basis date comparison against a local-basis value): Task 5's date-boundary formula, Task 6's "today" determination, Task 7's DayEditor-open guard — all independently re-verified correct by a second reviewer with fresh scenarios each time. Whole-branch review (round 1) then found 2 Critical issues no single task review could catch: (1) the *original reported bug was still fully reproducible* — the Today tab's body food checkboxes on a past day were still fully interactive and still wrote to the old broken local-scratch path, alongside the new correct `DayEditor` mechanism rather than instead of it; (2) the UTC-vs-local timestamp mismatch was far more severe than tracked — it silently broke the Today-tab edit lookup for any dose logged after ~5pm Pacific, not a near-midnight edge case. Both fixed (checkboxes now locked on past days via a new `isPastDay` prop through `MorningSection`/`EveningSection`; `fetchDoseLogDaysInRange` and `HistoryCalendar`'s day-key both now correctly bucket by local calendar date). 6 Important findings also fixed in the same round (missed-day banner told users to tap a disabled control; today's calendar cell was a dead click instead of routing to `/daily`; no error handling on the day-editor fetch; History page fetched the family's entire history just to find one date; the Today tab didn't reflect a position change without a manual reload; multi-month bulk-selection could delete off-screen rows). Round 2 re-review confirmed all 8 landed correctly with no regressions, found one more Important (an unnecessary reload on the History page, since nothing there is position-derived — fixed) and one pre-existing, higher-stakes instance of the same timestamp bug in the daily rollover reconciliation path — recorded as a carry-forward item rather than expanding this branch's scope, since it predates this feature and reachability wasn't fully traced. Full task + review ledger: `.superpowers/sdd/progress.md`.

**Dogfooding round 2 (2026-09-05):** After the History Calendar shipped, Project Owner reported 5 more issues from actual use. All fixed:
1. **Critical regression:** `DayEditor` pinned `floorWeek`/`floorDay` to the new position on every position-changing save, immediately disabling all Today-tab back-navigation after the very first correction — the opposite of what this feature exists to do. Fixed by leaving the floor untouched (only `currentWeek`/`currentDay`/`cycleStartDate`/`skipCount` update on a correction).
2. **Real gap, now fixed:** the daily reconciliation only ever wrote a `dose_log` record for the single most recent missed day — older days in a multi-day gap never got one, ever, so they showed no calendar icon and couldn't be corrected. Per Project Owner decision, now backfills every missed day (bounded to 60 days). This is the most sensitive change in the app's history and went through 5 rounds of implementation + review (see `.superpowers/sdd/progress.md` for the full account) — an off-by-one caught by the implementer's own mandated self-review before it was ever committed, then 2 further Critical issues found by opus-level review (a fetch-failure fallback that failed open instead of closed, risking duplicate rows; a Reaction Ramp day-counter that was incrementing once per backfilled day even when nothing was checked) plus 1 Important (a timezone anchor breaking at UTC+12+), all fixed and independently re-verified. Ready to merge: Yes.
3. `DayEditor`'s header now shows the actual calendar date instead of "Week X, Day Y" (position can be corrected later; the date a dose was given never changes).
4. `DayEditor` now respects food groups, matching the Today view (previously rendered every maintenance food flat and individually).
5. Treatment food checkboxes being locked in `DayEditor` for common real scenarios (a food not yet in `treatment_food_progress`, or more than one step behind its own edge) is a known, real limitation of the "edge-only" position-safety model — largely mitigated by fix #2 (every day now has a record to correct, in order).

**Dogfooding round 3 (2026-09-05):** Project Owner reported the treatment-food-editing and empty-days issues were *still* happening after round 2. Rather than guess, queried production directly (dose_log, dose_state, treatment_food_progress) against the real production family ("Joshy" — confirmed via the `families` table this is the live account, not a disposable test record; a separate seeded "test" family also exists in the same database but is not the one being used). Root cause: a position reset (Settings or New Food Cycle) sets both `floor_week`/`floor_day` *and* every treatment food's `treatment_food_progress` to the same specified position — but round 2's backfill explicitly excluded the floor day itself, so the one day a food could ever be edge-editable had no `dose_log` row and could never be opened. This affects essentially every family shortly after any reset, not an edge case. Fixed with a 1-line change (commit `c9909bd`) making the floor day itself backfillable; independently re-verified against the real production numbers by a 6th review round on this exact reconciliation block. Ready to merge: Yes. Also confirmed for the record: days *before* a reset correctly showing sparse/no data for the new cycle is by design, not a bug — the reset boundary is deliberate.

**Session paused 2026-09-06, mid-verification:** the round-3 fix (commit `c9909bd`) is live in code but had NOT yet taken effect for the real family as of pause time — confirmed via direct query that `dose_log` still had no Sept 3 row. This is expected: the backfill only runs when the **Today tab** (`/daily`) loads, not History — and the Project Owner had only been checking History. No manual writes were made to production data; only read queries for diagnosis.

**Dogfooding round 4 (2026-09-07):** Project Owner reported, with screenshots, that back-navigation, complete History day-marking, and treatment-food editing were *still* broken and flagged all three as "a must." Read-only queried production directly again (dose_state, dose_log, treatment_food_progress, schedules) for family "Joshy" rather than guess. Findings, one by one:
1. **Not a bug — the app is working as designed, but said so badly it looked broken.** `Peanut` (one of two active treatment foods, confirmed against the live schedule) has not been checked on any day since the Sept 2 reset — `treatment_food_progress` shows it frozen at week 1 day 3 (`completed_days: 2`, `last_completed_at: null`) while `Walnut` has advanced to week 1 day 4. The app's position model takes the *slowest* food as the global position (deliberate, so buffer/visit tracking reflects the worst case), so the global position — and therefore the floor, and therefore the Today-tab back arrow — is correctly pinned at week 1 day 3 until Peanut is checked. Per `getFoodEdgeState`, Sept 3 is the *only* `dose_log` day where Peanut's checkbox is unlocked (its position matches that day exactly); every other day (Sept 4–6) correctly locks it, but did so with **zero explanation** — a disabled checkbox indistinguishable from a bug. This is what the Project Owner was hitting on issue #3 (treatment foods) and, downstream, #1 (back-nav, since it can never advance until Peanut is actually checked on Sept 3 specifically).
2. **Confirmed real, fixed:** the Today-tab gap banner still told users to "use the ‹ arrow" to fix a missed day — dead advice ever since `/history/edit` was removed in favor of the History Calendar (commit `c70ec7e`), and doubly dead once floor == anchor, since the arrow is then permanently disabled and can never reach the gap at all. This is the direct, confirmed cause of complaint #1.
3. **Sept 2 showing no History icon — initially misdiagnosed as "by design," corrected after Project Owner pushed back.** First pass wrongly assumed this matched round 3's "days before a reset are sparse by design" conclusion. It doesn't: `cycle_start_date` is Sept 1, meaning Sept 1–2 *are* days 1–2 of the *current* cycle by the app's own math, not pre-reset history. Real root cause, found on re-investigation: `Settings`' `saveFoodPosition` (`app/settings/page.tsx`) — used to manually correct one food's week/day — re-pins `floorWeek`/`floorDay` to match the new global position on every save that changes it. This is the exact same regression already fixed in `DayEditor`'s `commitSave` back in round 2 ("stop pinning floor on corrections"), just never applied to this second place doing the same kind of write. This family used Settings to correct a food's position, which snapped the floor forward and permanently walled off Sept 1–2 from ever being backfilled or opened — not a one-off, this will recur for any family that uses Settings' per-food position correction. Fixed (commit `3402d50`): Settings now leaves the floor untouched, matching DayEditor; only `currentWeek`/`currentDay`/`cycleStartDate` update. **Sept 1–2 are not recoverable for this family** — the floor state before the erroneous re-pin was overwritten in place and isn't reconstructable from anything else stored.

Also fixed (commit `b823b9b`): `DayEditor` now shows an inline hint on every locked treatment checkbox — `"Edit Week X · Day Y to change this"` (or the ramp/not-tracked reason) — computed from the same edge-state check that locks it, so a family can find the one editable day instead of guessing; the Today-tab banner now links to History instead of the dead arrow instruction. Ready to merge: Yes, pending Project Owner verification below.

**Dogfooding bug found + partially fixed (2026-09-03):** Project Owner reported that going back a day on the Today tab and checking off a previously-missed treatment food didn't advance the day counter (stayed on Day 2 instead of becoming Day 3). Root cause (systematic-debugging): the Today tab's back-arrow (`components/DailyView.tsx` `handleNavigate`/`handleCheck`) only edits a local client-side scratch blob (`doseState.completedDays`) — it never touches `dose_log` or `FoodProgress`, so it can never advance position. The feature that actually does this already exists at `/history/edit` (`handleToggle` — recomputes `getGlobalPosition`, persists via `saveDoseState`), but nothing on the Daily page linked to it; the reconciliation banner's "go back and fix it" pointed users at the broken control. **Fixed:** banner now links directly to `/history/edit` (commit `ff653fb`) — this alone lets the Project Owner correct a missed day today. **Not yet fixed, deferred to a proper brainstorm per Project Owner's explicit choice:** (a) back-navigation on the Today tab should cover the entire current week, not just a few trailing days, with older days living only in History; (b) the Today tab's own back-arrow and `/history/edit` use two different, disconnected data sources for "what was checked" (`doseState.completedDays` vs. the real `dose_log` row) — unifying them is real design work, not a quick patch, and was explicitly not rushed under this fix; (c) History should collapse days by visit, expandable on demand — currently a flat list. All three carried forward as first-priority for the next session.
**Dogfooding round 5 (2026-09-08):** Sept 3/Peanut fix from round 4 confirmed working. Project Owner then re-parsed the schedule and reported treatment foods still uneditable and History still showing stale markings. Investigation found a third, deeper bug in the same subsystem: the New Food Cycle per-food starting-position stepper updates `treatment_food_progress` but never syncs `dose_state.current_week`/`current_day` to match, which silently disables the lazy-backfill loop entirely whenever a family starts a new cycle at a non-day-1 position — no `dose_log` rows get created for the gap, so there is nothing for the treatment-food editor to open. A second, more fundamental flaw sits underneath it: the backfill's date math counts backward from "yesterday" based on current position instead of using `cycle_start_date`/`skip_count` directly, so it can assign wrong calendar dates or silently collide with the *previous* cycle's leftover `dose_log` rows on the same dates. This was the 4th distinct bug found in this exact reconciliation subsystem in one session (different write path each time) — matching the systematic-debugging signal for an architectural problem, not another one-off patch. Paused implementation and brought it to Project Owner per that signal, along with two explicit feature asks (an alert + full counter reset on re-parse; asking what day the family is on and offering to fill in past days). Also corrected an earlier misstep from earlier this same session: a "fix" to Settings' floor-pinning behavior (commit `3402d50`) had been applied by pattern-matching against DayEditor's round-2 fix without checking `docs/superpowers/specs/2026-07-16-treatment-food-tracking-fixes-final-design.md`, which documented the *opposite* as intentional at the time. Project Owner's decision below (via a separately-drafted session brief covering New Food Cycle bugs 1-3 and the Trailing Edit redesign) confirms `3402d50`'s direction was actually correct going forward — the floor should only move on a real reset — so no revert was needed, but the process gap (not checking design docs before pattern-matching a "same bug") is worth remembering. Full ticket: "Trailing Edit Redesign + Re-parse Redemotion" (Phase 4, above) — supersedes Phase 2 F6, folds in both feature asks as constraints. **No code changes made this round** — planning/ticketing only, per Project Owner's explicit choice to redesign properly rather than patch a 4th time.

**Dogfooding round 6 / Trailing Edit Redesign implementation (2026-09-09):** Executed via brainstorm → write-plan → subagent-driven-development in an isolated worktree. Full detail in the Phase 4 entry above; summary: all 10 tasks complete and independently reviewed clean, one ramp-carve-out fix round (2 Important findings, both confirmed by Project Owner and fixed), and one critical fix found during the final regression pass — `DayEditor.tsx` and Settings' `saveFoodPosition` both still moved `cycle_start_date` on routine corrections, which used to be harmless but, now that `cycle_start_date` is the sole editable boundary, would have silently reintroduced this whole redesign's target bug via a different field. Whole build (tests/tsc/build) fully clean, zero remaining `floor_week`/`floor_day` references anywhere.

**Merged to `main` and deployed to production 2026-09-11.** Project Owner explicitly authorized a direct merge without the standing UI-sign-off gate for this round. `worktree-trailing-edit-redesign` (`cde1acd`) fast-forward-merged into `main`, pushed to `origin/main`, Vercel production build confirmed READY. The deferred `floor_week`/`floor_day` drop migration then applied to production (only after confirming the new code — which no longer reads those columns — was actually live), verified gone via `information_schema.columns`. Ticket closed end to end: original 10 tasks + Recompute Anchor Fix's 7 tasks + I1/I2's 3 tasks, every finding fixed and re-verified, now live.

Next Action (immediate, active): brainstorm the iOS App Store publishing piece itself (Capacitor build/signing config, App Store Connect listing, demo-account safety given the native build's hardcoded production API URL, TestFlight setup) — see "iOS App Store Publishing" under Phase 4.

Next Action (queued behind that, no urgency): Travel Day Buffer sign-off (onboarding Yes/No question, Settings toggle, daily view buffer number + info-sheet copy — still pending, unrelated to this ticket) and History Calendar sign-off (Today-tab 10-day shortcut with locked past-day checkboxes and working back-navigation after a correction, calendar day-status icons on every backfilled day, view/edit/save/confirm flow with food grouping and calendar-date header, adapted bulk-delete), plus the next Phase 4 backlog item (Milestone Email, Emergency Medication Expiry Tracker, or Native Push Notifications).

---
