# Build 6 Beta Release Plan (Tasks 31 to 44)

Status: approved to run without plan sign-off (Project Owner, 2026-12-05, "for this run only, do not wait for my approval of the Architect plan: take the recommended option, log every decision, and continue"). Slice 2a (Tasks 24 to 30) is already built and is part of build 6. Slice 2 (Tasks 18 to 23) is not in scope.

## Goal
One beta-ready build 6: Slice 2a, the visit load-failure fix, locked zoom, three known bugs, and the privacy work that lets `docs/privacy-policy-draft.md` be published.

## Hard limits (Project Owner)
No push, no merge to origin, no production database or storage changes, no deploy, no build upload, no key rotation. Migrations are written and tested away from production. Any option that deletes or rewrites existing data, or cannot be undone, is skipped and logged.

## Findings that drive the plan (read-only checks on production, 2026-12-05)
- `families` and `dose_log` each have a SELECT policy for the `anon` role with `USING (true)`. Anyone holding the public app key (it ships inside the app and the website) can read every family row (child name, photo URL, visit, appointment, groups) and every dose log, without signing in.
- `profiles` UPDATE policy checks only `auth.uid() = id`, so a signed-in user can set their own `family_id` to any family's id and then read and write that family.
- The `avatars` bucket is public. Any photo URL opens without signing in.
- `/api/parse-schedule` and `/api/upload-photo` accept requests with no sign-in. Upload takes a `familyId` from the form and writes with the service role, so anyone can overwrite any family's photo.
- `push_subscriptions` INSERT checks only `user_id`, not `family_id`, so a user could subscribe to reminders that name another family's child.
- `profiles` has no foreign key to `auth.users`; deleting an auth user leaves the profile behind.
- `dose_log` has no DELETE policy, so History bulk delete removes nothing (pre-existing, outside this scope, logged).
- iOS `Info.plist` has no `NSCameraUsageDescription` or `NSPhotoLibraryUsageDescription`. The photo picker offers the camera, and iOS kills an app that opens the camera without that key.
- Settings, Edit Foods and the time fields use 14px inputs (`text-sm`), which makes iOS zoom on focus. The viewport does not set a maximum scale.
- Onboarding uses "child name is set" as its "already onboarded" signal, so an optional name needs another signal.
- "Enter foods manually instead" on setup goes to onboarding, which bounces back to setup when there is no schedule. Edit Foods has no way to add a food or medication.

## Decisions (logged, recommended option taken)
1. A (load failure): when the stored visit number fails to load, Confirm writes no `visit_number` at all, even if the notes name a next visit. The review card says "Couldn't load the current visit. It stays as it is; change it in Settings." Literal reading of the instruction.
2. Zoom lock: viewport `maximum-scale=1, user-scalable=no`; one unlayered CSS rule sets every input, select and textarea to at least 16px (beats Tailwind utilities, which sit in a layer); `overflow-x: clip` on html and body stops sideways panning. The existing 14px look of labels is unchanged.
3. Sign-out on every signed-in screen: Today, History, Foods and Settings already reach it through Settings. Setup, onboarding, new cycle and re-parse get a "Sign out" text button in the header. Login, privacy and disclaimer are signed-out screens.
4. Unverified email: on sign in, Supabase's `email_not_confirmed` error shows "Confirm your email first. Open the link we sent to <email>, then sign in." with a "Resend link" button. Sign up with no session shows "Check your email" instead of jumping to setup.
5. Login scroll: the 90px bottom-nav spacer moves from the layout into BottomNav, so screens without the nav get no extra height; login uses `100dvh`.
6. Privacy database work ships as one migration, `20261205_privacy_hardening.sql`, applied at release (not now). It drops the two anon policies, revokes table rights from `anon`, limits profile updates to named columns (family_id excluded), adds the family check to push subscriptions, makes the avatars bucket private with family-folder policies, adds consent columns plus a `record_ai_consent` function, adds `families.onboarded_at`, and adds a `parse_events` table for rate limiting. It deletes nothing and rewrites no existing rows. No backfill: the app treats "onboarded_at set OR name set" as onboarded.
7. Migration testing: Docker is not running, so the migration is tested in PGlite (in-memory Postgres in the session scratchpad) against a schema rebuilt from production's catalog, with stub `auth` and `storage` schemas. This proves the SQL runs and the policies behave as intended; it is not a test against Supabase itself.
8. Server sign-in check: API routes take `Authorization: Bearer <access token>` and verify it with the service-role client. Parse also requires current AI consent on the server.
9. Rate limit: 10 parses per hour and 30 per day per user, counted in `parse_events` with the service role. Over the limit returns 429 "Too many parses. Try again later."
10. Parse text limit: 20,000 characters after on-device filtering; larger is rejected with 413.
11. On-device filter: line based. It keeps lines under recognised food, medication and next-visit headers (daily, maintenance, weekly, "N / Week" and variants, treatment, escalation, recommended, medication), plus any next-visit or next-appointment line. Everything else is dropped. Identifiers harvested from labelled fields anywhere in the note (patient, name, DOB, MRN, record, ID, address, phone, provider, physician, signed by) are removed from kept lines, along with phone numbers, emails, long digit runs, street addresses, ZIP codes, "Dr." names and names with credentials. Dates are removed except on next-visit or appointment lines. Long narrative lines with no number are dropped. No recognised section: error, nothing sent, manual entry offered. The server keeps its existing strip pass as a second layer.
12. The child's name stored in the app (if any) is also removed from the outgoing text.
13. Preview: a read-only box shows exactly the text that will be sent and how many lines were left out, with Send and Cancel.
14. AI consent: one versioned text in `lib/consent.ts` naming Anthropic. Sign-up has an unticked checkbox; the choice goes in sign-up metadata and the new-user trigger stores it with the server time. Before any parse, consent must be "granted" on the current version, or the consent sheet shows (Allow / Not now). Existing users with no record see the sheet once on Today. Declining keeps the app usable and offers manual entry. A test pins the consent text to its version, so the text cannot change without a new version.
15. Only known schedule fields are saved: the server rebuilds the AI response field by field (`pickSchedule`), dropping unknown keys and coercing types.
16. Pasted text lives only in component state. It is never written to storage, logs or Supabase. The server never logs request bodies, and its error messages never echo the text.
17. Manual entry: setup's "Enter foods by hand" saves an empty schedule and opens Edit Foods; Save there continues to onboarding. Edit Foods gains "Add" for daily, weekly and medications always, and for treatment foods only before onboarding is complete (adding a treatment food mid-cycle would need a starting position, which is out of scope).
18. Delete Account: Settings → Account → Delete account opens a confirmation sheet. The server deletes push subscriptions and the profile, then the whole family (schedule, dose log, positions, groups and photos) only if no other member remains, then the auth user. If someone else shares the family, their access and the family's data stay. Logged because the request says "all data".
19. Photos: stored as a path in the private bucket. The app shows them through short-lived signed links. An old full public URL in `child_photo_url` is read as a path, so no row needs rewriting. "Remove photo" deletes the file and clears the field.
20. Name optional: no "Name is required" errors. Reminders and screens fall back to "your child" or omit the name.
21. Privacy page: text from `docs/privacy-policy-draft.md` without the DRAFT line and the "Before publishing" checklist. The draft names the developer; it is kept because the instruction is to match the draft, though the project rule says no personal names in the codebase (flagged). "Effective" date set to the build date placeholder "December 2026" until the Project Owner publishes. Linked from Today (footer) and login.
22. No child's name in UI text: the onboarding placeholder "e.g. Joshy" becomes "First name (optional)", and the package name drops the child's name.
23. iOS: add camera and photo-library usage descriptions. `CFBundleDisplayName` "TIP Pal" is a known flag outside this scope and is left alone.

## Tasks
- Task 31: zoom lock, 16px inputs, no panning. Files: `app/layout.tsx`, `app/globals.css`. Tests: source checks.
- Task 32: visit load-failure fix. Files: `components/NewCycleFlow.tsx`, `lib/supabase.ts` (`buildCycleFamiliesUpdate` takes `undefined` to mean leave unchanged). Tests: builder and source checks.
- Task 33: sign-out on setup, onboarding, new cycle, re-parse. Tests: source checks.
- Task 34: unverified email and sign-up "check your email". Files: `app/login/page.tsx`, `lib/authMessages.ts`. Tests: unit.
- Task 35: login does not scroll. Files: `app/layout.tsx`, `components/BottomNav.tsx`, `app/login/page.tsx`. Tests: source checks.
- Task 36: migration plus PGlite test. Files: `supabase/migrations/20261205_privacy_hardening.sql`, `scripts/test-migration/`.
- Task 37: server routes. Files: `lib/server/auth.ts`, `lib/server/pickSchedule.ts`, `lib/server/rateLimit.ts`, `app/api/parse-schedule/route.ts`, `app/api/upload-photo/route.ts`, `app/api/delete-account/route.ts`. Tests: unit for pickSchedule, rate limit and route source checks.
- Task 38: on-device filter. Files: `lib/planFilter.ts`, `lib/fixtures/clinicNote.ts`. Tests: fake clinic note with name, DOB, record ID, address, phone and provider names; none in the outgoing request body.
- Task 39: PlanParser component (instructions, preview, consent gate, manual entry, auth header). Files: `components/PlanParser.tsx`, `lib/parseClient.ts`, `app/setup/page.tsx`, `components/NewCycleFlow.tsx`.
- Task 40: consent at sign-up and on Today. Files: `lib/consent.ts`, `components/ConsentSheet.tsx`, `app/login/page.tsx`, `app/daily/page.tsx`, `lib/supabase.ts`.
- Task 41: manual entry. Files: `app/setup/page.tsx`, `app/edit-foods/page.tsx`, `lib/manualFoods.ts`.
- Task 42: name and photo optional and removable. Files: `app/settings/page.tsx`, `app/onboarding/page.tsx`, `lib/supabase.ts`, `lib/avatar.ts`, `app/api/send-reminders/route.ts`.
- Task 43: Delete Account UI. Files: `app/settings/page.tsx`, `lib/supabase.ts`.
- Task 44: privacy page, links, D14, Info.plist. Files: `app/privacy/page.tsx`, `app/login/page.tsx`, `components/DailyView.tsx`, `app/onboarding/page.tsx`, `package.json`, `ios/App/App/Info.plist`.

## Release order (each step needs the Project Owner's go)
1. Project Owner UI sign-off.
2. Apply `supabase/migrations/20261205_privacy_hardening.sql` to production (it runs in one transaction). Verify read-only: the anon policies are gone, profiles.family_id is not updatable, the avatars bucket is private, `record_ai_consent` exists.
3. Push main. Vercel deploys the web app and the new API routes.
4. Confirm the production deploy is READY on the pushed commit. Smoke test on the test account only: sign in, consent sheet on Today, paste preview and Send, photo add and remove, Delete Account on a throwaway account.
5. Bump CURRENT_PROJECT_VERSION to 6, `npm run build:native`, build checks, open Xcode. Project Owner archives and uploads.
6. Optional later: enable leaked-password protection in Supabase Auth (security advisor).

Rollback: `supabase/rollback/20261205_privacy_hardening_revert.sql` (reopens the holes; last resort).

## Build 5 during the release (from step 2 until build 6 is installed)
- Parse (setup, New Cycle, Re-parse) fails with "Sign in required" from step 3: build 5 sends no sign-in token.
- Photo upload fails from step 3 for the same reason.
- The child photo shows as a broken image from step 2: the bucket is private and build 5 uses the public link. Between steps 2 and 3, the web app shows the same.
- Everything else keeps working: Today, checks, History, Settings, reminders. Reads and writes all happen as the signed-in user, which the migration keeps.
- Option if the broken photo matters: run the bucket statements (D4 block) as a separate step after build 6 is installed, accepting public photos until then.
