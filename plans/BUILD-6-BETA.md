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
14. AI consent: one versioned text in `lib/consent.ts` naming Anthropic. ~~Sign-up has an unticked checkbox; the choice goes in sign-up metadata and the new-user trigger stores it with the server time.~~ Before any parse, consent must be "granted" on the current version, or the consent sheet shows. ~~Existing users with no record see the sheet once on Today.~~ **Superseded by Task 64 (2026-12-14):** consent is no longer asked at sign-up or on Today; it is asked when a parse starts (decision 50). Declining keeps the app usable and offers manual entry. A test pins the consent text to its version, so the text cannot change without a new version.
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
- Task 40: consent at sign-up and on Today (moved to the first parse by Task 64, 2026-12-14). Files: `lib/consent.ts`, `components/ConsentSheet.tsx`, `app/login/page.tsx`, `app/daily/page.tsx`, `lib/supabase.ts`.
- Task 41: manual entry. Files: `app/setup/page.tsx`, `app/edit-foods/page.tsx`, `lib/manualFoods.ts`.
- Task 42: name and photo optional and removable. Files: `app/settings/page.tsx`, `app/onboarding/page.tsx`, `lib/supabase.ts`, `lib/avatar.ts`, `app/api/send-reminders/route.ts`.
- Task 43: Delete Account UI. Files: `app/settings/page.tsx`, `lib/supabase.ts`.
- Task 44: privacy page, links, D14, Info.plist. Files: `app/privacy/page.tsx`, `app/login/page.tsx`, `components/DailyView.tsx`, `app/onboarding/page.tsx`, `package.json`, `ios/App/App/Info.plist`.

## Release order (each step needs the Project Owner's go)
1. Project Owner UI sign-off.
2. DONE 2026-12-06: the Project Owner applied `supabase/migrations/20261205_privacy_hardening.sql` to production and verified it read-only. Do not apply it again. (Confirmed read-only the same day during the fix round: no `anon_read_*` policies remain, `record_ai_consent` exists and is not executable by anon.)
3. Push main. Vercel deploys the web app and the new API routes.
4. Confirm the production deploy is READY on the pushed commit. Smoke test on the test account only: sign in, consent sheet when the paste screen opens (Task 64), paste preview and Send, photo add and remove, Delete Account on a throwaway account.
5. Bump CURRENT_PROJECT_VERSION to 6, `npm run build:native`, build checks, open Xcode. Project Owner archives and uploads.
6. Optional later: enable leaked-password protection in Supabase Auth (security advisor).

Rollback: `supabase/rollback/20261205_privacy_hardening_revert.sql` (reopens the holes; last resort).

## Build 5 during the release (from step 2 until build 6 is installed)
- Parse (setup, New Cycle, Re-parse) fails with "Sign in required" from step 3: build 5 sends no sign-in token.
- Photo upload fails from step 3 for the same reason.
- The child photo shows as a broken image from step 2: the bucket is private and build 5 uses the public link. Between steps 2 and 3, the web app shows the same.
- Everything else keeps working: Today, checks, History, Settings, reminders. Reads and writes all happen as the signed-in user, which the migration keeps.
- Option if the broken photo matters: run the bucket statements (D4 block) as a separate step after build 6 is installed, accepting public photos until then.

## Fix round (Project Owner, 2026-12-06): Tasks 45 to 52

Status: run without plan sign-off, same terms as above (recommended option taken, every decision logged, anything that deletes or rewrites existing data skipped). Hard limits unchanged: no push, deploy, upload or production change. The two new migrations were written and tested in PGlite; both applied and verified 2026-12-06; do not apply again.

Each bug is logged in BRIEF.md Carry Forward with its diagnosis. Filter fixes are tested against a new fixture, `lib/fixtures/clinicExport.ts`, which copies the layout of the real Visit 9 export (letterhead, patient line, letter, encounter, assessment, plan of care with Medications, Special Considerations, inline Recommended Foods, dosing strategy, maintenance, treatment foods, next visit, follow up, sourcing, skip rules, labs, dosing instructions, family tips, anaphylaxis plan, contact block, Reminders table with "on or around <date>", Current Medications table, vitals, demographics, care team) with an invented name, DOB, record ID, address, phones, emails and provider names. The real export is not copied into the repo. The existing fixture stays.

### Decisions
24. Bug 1: "Current Medications", "Medications Administered", and medication list, history, reconciliation, home, active and outpatient medication headers, plus "Prescriptions", are drop headers. Drop headers win over keep words.
25. Bug 1 (cause 2): a keep word counts only within the first three words of a header, so an all-caps directions line such as "APPLY TOPICALLY TO THE AFFECTED AREA TWICE DAILY" is not a new food section. It then falls to the all-caps rule and is a drop header.
26. Bug 2: any line with "on or around <date>" is kept as a next-visit line. Only the phrase and date are sent, written as "Next appointment: on or around <date>", so the appointment name and provider on nearby lines stay on the device. If there are several, only the earliest date is sent.
27. Bug 3: "Special Considerations", "Considerations" and "Precautions" are drop headers. A follow-up line counts as a next-visit line only when "Follow up" starts the line ("Follow up: 9 weeks", "Follow-up visit on ..."). "Pulmonary Follow-Up" no longer matches.
28. Bug 4: a line whose text before its first colon is a keep header (same rules, at most 8 words, no dose) starts that section, and the whole line is kept and scrubbed. If the text before the colon is a drop header, the section is dropped. Other "label: value" lines are unchanged.
29. Bug 5: new migration `20261206_dose_log_delete_policy.sql` adds `auth_delete_dose_log` (DELETE, role `authenticated`, the same family check as the existing dose_log policies). It deletes nothing itself; it lets the existing History delete work. Applied and verified 2026-12-06; do not apply again. Rollback: `drop policy if exists auth_delete_dose_log on public.dose_log;`
30. Bug 8: new migration `20261206_revoke_handle_new_user.sql` revokes EXECUTE on `public.handle_new_user()` from PUBLIC, `anon` and `authenticated`. The trigger still fires on sign-up, because Postgres does not check EXECUTE when a trigger fires; the test proves it with a role that has no EXECUTE. Applied and verified 2026-12-06; do not apply again. Rollback: `grant execute on function public.handle_new_user() to public, anon, authenticated;` The same default grant on `rls_auto_enable`, `increment_skip_count`, `upsert_checked_food` and `ensure_dose_log_day` is logged, not changed (out of scope; the last three are invoker functions the app calls).
31. Bug 6: sign-up has a required, unticked "I am 18 or older" checkbox. Create account stays disabled until it is ticked, and a line of text says why (not colour alone). `handleSignUp` refuses without it. The answer is sent as sign-up metadata (`adult_confirmed: true`), which Supabase stores on the auth user with its creation time. No migration and no server check: a server check in the new-user trigger would block build 5 sign-ups, which send no such field.
32. Bug 7: the privacy draft and the in-app policy say that in a shared family only your own sign-in is removed and the family's data stays until the last member deletes their account. The draft file is edited too, because the policy test requires the app and the draft to match. The Delete Account sheet uses the same words.
33. Real parse path: the Claude call, the second-layer strip and the rebuild move from the route into `lib/server/parseCore.ts` (`parseScheduleText(text, apiKey)`). The route calls it unchanged after sign-in, consent and rate limit. `scripts/parse-fixture.ts` sends the filtered fixture through the same function without touching Supabase, so it writes nothing to `parse_events`.

### Tasks
- Task 45: fixture `lib/fixtures/clinicExport.ts` (FAKE_CLINIC_EXPORT, FAKE_EXPORT_IDENTIFIERS) plus failing tests for bugs 1 to 4 in `lib/planFilter.export.test.ts`, including the outgoing-request check.
- Task 46: filter fixes for bugs 1 to 4 in `lib/planFilter.ts`; all old filter tests still pass.
- Task 47: dose_log DELETE policy migration plus PGlite checks.
- Task 48: handle_new_user revoke migration plus PGlite checks. The harness setup moves to `scripts/test-migration/base.mjs`; the new script is `scripts/test-migration/fix-round.mjs`.
- Task 49: 18+ confirmation at sign-up (`app/login/page.tsx`, `lib/signUp.ts` helper for the metadata), with tests.
- Task 50: shared-family wording in `docs/privacy-policy-draft.md`, `lib/privacyPolicy.ts` and the Delete Account sheet, with tests.
- Task 51: `lib/server/parseCore.ts` extraction; route and prompt tests read the new file.
- Task 52: run the filtered fixture through `parseScheduleText` and compare every food, dose, medication and date with the note.

### Fix round outcome (2026-12-06)
All eight bugs fixed on local main. Tests: 548 passing, typecheck clean, production web build passes, PGlite 40/40 and 15/15. Both new migrations applied and verified 2026-12-06; do not apply again.

Reviewer notes (accepted, logged): a keep word must sit in the first three words of a header, so an unusual header such as "Foods to give 3 times per week" would fall back to the all-caps and colon rules. "Considerations" is a broad drop word. The appointment date is sent only when the paste has at least one food or medication section, the same rule as the next-visit line.

Real parse path (Task 52, `scripts/parse-fixture.ts`, model claude-sonnet-4-6, run twice, identical results) on the filtered fake export:
- Matches the note: 4 daily foods with doses and CAPPED flags; 5 weekly foods with counts (flax "Crush before serving"); both treatment foods' four weeks with doses, units and the final week; 6 recommended foods with doses and "3-5"; Zyrtec 5 mg and Flovent 2 puffs; next visit 7; appointment date 2026-06-19 from "on or around 06/19/2026".
- Filled in where the note says nothing: weekly units "nut"/"nuts" (the note gives only counts, for example "Pine Nut (20)"); unit "whole" for 1 Apple and 1 Pear; Zyrtec frequency "once daily" (the note gives none); visitNumber "6", inferred from "Next visit: (Visit #7)" because the note never states the current visit.
- Lost: "(Crushed)" on Sunflower Seed in recommended foods (that list has no prep-note field).
- No food, dose, medication or date differs from the note.

Release order from here (each step needs the Project Owner's go): UI sign-off; push main (both `20261206` migrations are already applied and verified 2026-12-06; do not apply again); confirm the deploy is READY on the pushed commit and smoke test on the test account; bump to build 6, build:native and checks, open Xcode; Project Owner archives and uploads.

## Bug 9 (Project Owner, 2026-12-07): Task 53, medications kept on Re-parse / New Cycle

Diagnosis: see BRIEF bug 9. `handleConfirm` saved the parse's medication list as is; the review screen did not show medications.

### Decisions (recommended option taken)
34. Medications are compared by name (case, brackets and extra words after a whole-word prefix ignored, e.g. "Zyrtec" = "zyrtec (cetirizine)"). Each pair is kept, changed (dose, unit or frequency differs; a blank field in the parse is not a change; "5 mg" = dose "5" + unit "mg"), missing from the new plan, or new in the plan.
35. Defaults keep the current list: a changed dose keeps the current dose, a missing medication stays, a new medication is not added. Each is a checkbox on the review screen ("Use new: ...", "Remove", "Add"). Exception: a family with no medications gets the plan's medications added by default, because there is nothing to keep.
36. Choosing a new dose keeps the current medication name, so the daily check-mark keys (`morning-med-<name>`) still match.
37. The badge on each row shows what Confirm will save (Kept / Updated / Removed / New / Not added), not what the parse found.
38. The intro list gains "Your medications stay the same unless you change them on the review screen". No database change; the family's current medication list is not touched by this fix.

### Task 53
- `lib/medications.ts`: `compareMedications`, `defaultMedChoices`, `resolveMedications`, `medNamesMatch`, `medDiffers`, `medLine`.
- `components/NewCycleFlow.tsx`: Medications card on the review screen; `handleConfirm` saves `{ ...parsedSchedule, medications: resolveMedications(medRows, medChoices) }`.
- Tests: `lib/medications.test.ts` (13).

### Outcome (2026-12-07)
561 tests passing, typecheck clean. Reviewer: the only other schedule writes are Edit foods (user edits) and Setup (only when there is no schedule), so Re-parse / New Cycle was the only path that could drop medications. Needs UI sign-off on the review card.

## Account deletion email and required email verification (Project Owner, 2026-12-08): Tasks 54-55

### Decisions
39. Shared family (Project Owner's answer, 2026-12-08): keep decision 18. The last member's deletion wipes the whole family; a member who leaves a shared family removes only their own sign-in.
40. Email service: Resend (Project Owner's choice), called over HTTPS from `lib/server/email.ts`, no new package. Env vars on Vercel: `RESEND_API_KEY` (secret) and `MAIL_FROM` (e.g. `Tip Pal <no-reply@your-domain>`). Without them the email is skipped.
41. The confirmation email never blocks deletion (App Store 5.1.1(v)): the route reads the address first, deletes everything and the sign-in, then sends. A failed or skipped send returns `emailSent: false`; the app shows "Your account has been deleted" with "We couldn't send the confirmation email, but your account and data are deleted." No retry of the email is offered, because the account no longer exists; a failed deletion step still shows its own error and can be retried as before.
42. Delete account moves to the bottom of Settings: the Account section (Sign out, Delete account) is now after Legal and Save, just above the version line. The confirm sheet is unchanged.
43. Email verification: Supabase's Confirm email setting is the gate (Project Owner turns it on). The app adds a second layer: `getSession` treats a session without `email_confirmed_at` as signed out, and sign in / sign up with an unconfirmed email sign out and show the confirm step. All 3 production users are confirmed (read-only count, 2026-12-08), so nobody is locked out. The server routes do not check confirmation themselves; with Confirm email on, no unconfirmed user gets a token.
44. Privacy policy: Resend added to "Who processes your data" with "Resend keeps sent emails and their logs for 30 days" (resend.com/security/gdpr, checked 2026-12-08; added to the pre-publish checklist). The row lists sign-up and reset emails too, which is true once Resend is Supabase's SMTP.

### Tasks
- Task 54: `lib/server/email.ts` (deletionEmail, sendEmail); route sends after deleteUser and returns emailSent; `deleteAccount()` returns `{ emailSent }`; Settings deleted screen; Account section moved last. Tests in `lib/accountDeletion.test.ts`.
- Task 55: `lib/emailVerified.ts`; `getSession` and login gate. Tests in the same file. Two older source tests updated to the new code shape.
- Review follow-up (2026-12-08): the deletion steps move unchanged from the route to `lib/server/deleteAccount.ts` (`deleteAccountData(admin, userId)`), so `lib/deleteAccount.data.test.ts` can run them against an in-memory database with production's cascades (profiles has no foreign key to auth.users). Tests: two-member family (one leaves, the family survives) and last member (everything wiped).

### Project Owner setup (manual; never paste keys into chat; in this order)
1. Resend: verify the sending domain (its SPF and DKIM DNS records, plus a DMARC record such as `v=DMARC1; p=none; rua=mailto:<you>`; wait until Resend shows it verified), then create an API key with sending access only.
2. Vercel (production): add `RESEND_API_KEY` (sensitive) and `MAIL_FROM` (e.g. `Tip Pal <no-reply@your-domain>`).
3. Supabase dashboard → Authentication → SMTP: host `smtp.resend.com`, port 465, user `resend`, password = the API key, sender = the same address as MAIL_FROM.
4. Send a test sign-up email to a real inbox (a new throwaway account on the web app) and confirm it arrives, not in spam.
5. Only then: Supabase → Authentication → Sign In / Providers → Email: Confirm email ON.

Why this order: with Confirm email on and no working SMTP, new sign-ups fail or hit the built-in sender's limit, so nobody new can get in.

Free tier: 100 emails a day (resets 00:00 UTC) and 3,000 a month; over the cap, sends fail with 429. Deletion still completes; sign-up and reset emails would wait until the next day.

### Outcome (2026-12-08)
575 tests passing, typecheck clean, production web build passes. Needs UI sign-off: Settings order, the deleted screen and its two messages. Release: the email needs the pushed server route plus steps 1-5; the Settings and login changes ship in build 6.

## Follow-up (Project Owner, 2026-12-09)
- Resend cooldown: on the sign-up "Check your email" screen and the sign-in "Confirm your email first" screen, "Send the link again" is disabled for 60 seconds after a successful send, with "You can send it again in N seconds" under it (polite live region), then re-enabled. A failed send starts no wait. Each screen keeps its sent message ("Link sent again." / "Link sent. Check your email."); both now show "Sending…" while sending. Leaving the screen still resets the state. Logic in `lib/resendCooldown.ts`, tests in `lib/resendCooldown.test.ts`.
- Spam folder line: "If you don't see it, check your spam or junk folder." under the existing text on both confirm-email screens (`SPAM_FOLDER_TEXT` in `lib/resendCooldown.ts`). Copy only.

## Password reset, email confirmed page, password rule (Project Owner, 2026-12-14): Tasks 56-58

Goal: a user who forgot their password can set a new one from the emailed link; a new user sees a clear "email confirmed" page; the sign-up form states the password rule up front. No native deep links: on iPhone both links open in Safari. Constraints: no new package, no deep links, no change to the Supabase client options beyond these redirects, no schema change, the privacy page is unchanged, `npm run build:native` must still pass.

### Decisions
45. Auth email links always use the production web address `https://tippal.behrman.dev` (`PRODUCTION_WEB_URL` in `lib/appUrl.ts`, the same address `scripts/build-native.js` gives `NEXT_PUBLIC_API_BASE_URL`), on native and on web, never `window.location.origin` (that is `capacitor://localhost` in the app). A test checks the two stay equal. Side effect: a reset or confirmation link requested from a local dev or preview build also opens production.
46. The minimum password length is 8, in one constant (`MIN_PASSWORD_LENGTH` in `lib/passwordRules.ts`), used by sign-up and /reset-password. Sign-in never checks length.
47. After a successful reset, /reset-password signs out that browser only (`signOut({ scope: "local" })`), so "Go to sign in" shows the sign-in form instead of jumping into the app. Other devices stay signed in. (Assistant's call, not in the request; reversible.)
48. "Request a new link" on the expired state links to `/login?forgot=1`; the login page opens the Forgot password form when it sees `forgot=1`.
49. The sign-up confirmation resend ("Send the link again") also passes `emailRedirectTo`, so a resent link lands on /email-confirmed like the first one. (Assistant's call; without it a resent link would open the root page.)

### Task 56: /reset-password (web, works in Safari on iOS)
- On load, detect the recovery session: `onAuthStateChange` PASSWORD_RECOVERY, with a `getSession` fallback.
- Two fields, new password and confirm, 16px inputs, 44px targets, zoom locked; no bottom nav (route in `HIDDEN_ROUTES`). Both must match and meet the minimum length, explained in words.
- Submit calls `auth.updateUser({ password })`. Success: "Password updated. Return to the Tip Pal app and sign in." with a "Go to sign in" link. Errors (too short, weak, same password, expired session, server error) in words.
- No recovery session (expired or used link): "This link has expired or was already used. Request a new one." with a link to the Forgot password form.
- `resetPasswordForEmail` passes `redirectTo` = production URL + `/reset-password` (decision 45).
- Tests: `lib/passwordReset.test.ts`.

### Task 57: /email-confirmed
- Static message "Your email is confirmed. Return to the Tip Pal app and sign in." with a sign-in link for web users, same styling, no bottom nav.
- `signUp` passes `emailRedirectTo` = production URL + `/email-confirmed` (decision 45; resend too, decision 49).
- Tests: `lib/emailConfirmed.test.ts`.

### Task 58: password rule on sign-up
- Hint "At least 8 characters" under the sign-up password field, helper text style, linked with `aria-describedby`.
- Before `auth.signUp`, check the length in the app: under 8 shows "Use at least 8 characters." and Supabase is not called. The 18-or-older check and all other behavior stay.
- Sign-in has no length check; existing accounts with shorter passwords still sign in.
- Tests: `lib/signUpPassword.test.ts`.

### Project Owner setup (manual)
Supabase → Authentication → URL Configuration → Redirect URLs: add `https://tippal.behrman.dev/reset-password` and `https://tippal.behrman.dev/email-confirmed`. Site URL stays `https://tippal.behrman.dev`. Without the allow-list entries Supabase ignores the redirect and sends the user to the Site URL (today's behavior: signed in on the web, no way to set a password). The minimum password length setting (8) is the Project Owner's change in Supabase → Authentication → Providers → Email.

### Task 59: privacy wording corrections (Project Owner, 2026-12-14)
In `lib/privacyPolicy.ts` and `docs/privacy-policy-draft.md`: the backup claim ("Deleted data is removed from backups within six months.") is replaced by "When you delete your account, your data is deleted from our database immediately."; the Anthropic paragraph is now only "Anthropic deletes API inputs and outputs within 30 days, or longer if content is flagged for safety review."; effective date December 14, 2026. Neither text had a Vercel log retention number, so nothing was removed for that. The draft's "Before publishing" checklist (not shown in the app) is unchanged. Tests in `lib/privacyPolicy.test.ts`.

### Task 60: /email-confirmed expired state (Project Owner, 2026-12-14)
The page reads its own URL hash and query string (no Supabase client). Any of `error`, `error_code` or `error_description` shows "This link has expired or was already used. If you already confirmed, sign in. If not, sign in and we will send a new link." instead of the confirmed message; the heading reads "Link expired" in that case (assistant's call, so the heading doesn't say "Email confirmed" over an expired link). Nothing shows until the URL is read, so the confirmed message never flashes. The raw error text is never shown. "Go to sign in" stays in both states. Check in `lib/emailVerified.ts` (`confirmLinkStatus`), view in `components/EmailConfirmedMessage.tsx`, tests in `lib/emailConfirmed.test.ts`.

### Task 61: deletion sentence and contact address (Project Owner, 2026-12-14)
- Part A: the Task 59 sentence now matches `lib/server/deleteAccount.ts`: "When you delete your account, your sign-in and profile are deleted from our database immediately. If you are the last member of your family, all of the family's data is deleted at the same time. If other members remain, the family's records stay for them." "How long we keep it" no longer says a shared-family deletion removes only the sign-in (it also removes the profile); it keeps only what stays for the other account. The rights list item now says "only your own sign-in and profile are removed". App and draft identical.
- Part B: the policy's contact address is now `support@behrman.dev`, from one constant (`SUPPORT_EMAIL` in `lib/contact.ts`). The sending address and MAIL_FROM are unchanged.

### Task 62: consistency fixes (Project Owner, 2026-12-14)
The Settings Delete Account sheet now says "only your own sign-in and profile are removed" (matches the policy and `lib/server/deleteAccount.ts`). README contact is support@behrman.dev. Test: no app, lib, component, draft or README text says "only your own sign-in" without "and profile".

### Task 63: deletion email matches the policy and the code (Project Owner, 2026-12-14)
`lib/server/email.ts`: the backup sentence is removed; the last line is "If you did not ask for this, email support@behrman.dev." (from `SUPPORT_EMAIL`); both branches say "sign-in and profile", and the last-member branch says all of the family's data was deleted too. Sender unchanged (MAIL_FROM). Tests in `lib/accountDeletion.test.ts`.

## AI consent at the first parse (Project Owner, 2026-12-14): Task 64

### Decision
50. AI consent moves from sign-up to the moment a parse starts. The sign-up page has no AI consent text or control; the 18-or-older check, the password hint and rule and the privacy link stay. Storage is unchanged (`profiles.ai_consent`, `ai_consent_version`, `ai_consent_at`, written by `record_ai_consent`), and so is the recorded value ("granted" with `AI_CONSENT_VERSION` "2026-12-05.1"). The text is unchanged, so the version is not bumped and existing yes answers still count. No schema change: the new-user trigger already stores no answer (null) when sign-up metadata has none.
51. The Today consent prompt (decision 14, Task 40) is removed: with sign-up no longer asking, it would have asked every new user on Today, before any parse. (Assistant's call, needed for the goal.)
52. "Enter foods by hand" records nothing (previously "Not now" recorded "declined"). Anyone without a current yes is asked again at the next parse, as the text says. Existing "declined" records stay and also mean "ask".

### Task 64
- `components/PlanParser.tsx` (setup, New Cycle, Re-parse): when the paste screen opens, the stored answer is read; without a current yes the sheet shows before the paste box. Sheet (existing ConfirmSheet): heading "Optional: use AI to read my plan.", the consent text under it, buttons "Use AI to read my plan" (records yes, then the paste screen; or sends the previewed text if asked at Send) and "Enter foods by hand" (records nothing, clears any text, goes to manual entry). Send still checks, and a `consent_required` refusal from the server reopens the sheet. The "AI parsing is off" declined step is removed.
- `app/api/parse-schedule/route.ts`: the consent check (`lib/server/consentGate.ts`, `aiConsentGranted`) runs right after sign-in, before the body is read; refusal is 403 `{ error: "AI consent required", code: "consent_required" }`, no text, nothing logged. `lib/parseClient.ts` returns `consentRequired` for it.
- Text in one place: `AI_CONSENT_LEAD` + `AI_CONSENT_TEXT` = `AI_CONSENT_PROMPT` in `lib/consent.ts`.
- Tests: `lib/consentAtParse.test.ts`; older consent tests updated (`lib/consent.test.ts`, `lib/signUp.test.ts`, `lib/optionalChild.test.ts`, `lib/parseFlow.test.ts`, `lib/server.routes.test.ts`).

---

## TestFlight build 6 follow-ups (Project Owner, 2026-12-15): Tasks 65-67

### Task 65: first-run fixes
- A. `components/PlanParser.tsx` paste step: `PASTE_WHOLE_SECTION` (`lib/parseClient.ts`) "Copy the whole Plan of Care section, from the start through the next visit, and paste it here." directly above the paste box, same style as the existing instruction. Shown in setup, New Cycle and Re-parse (one component).
- B. Onboarding confirmation (step 4): buffer days come from `bufferAtStart` (`lib/bufferInfo.ts`), which calls Today's `calculateBufferFromProgress` with the same arguments (total treatment weeks, slowest food's week, completed days = day - 1, travel day). The ⓘ button and explanation sheet moved out of `DailyView` into `components/BufferInfo.tsx` (`BufferInfoButton`, `BufferInfoSheet`) and the text into `getBufferInfoCopy` in `lib/bufferInfo.ts`; Today and onboarding both use them. With no date, Next appointment and Buffer days both show "Add date", which returns to the date step (step 2). A dash remains only when a date is set but nothing can be counted (no treatment foods, or the date is today or past), the same as Today.
- C. User-visible "Weekly" group labels renamed to "Non-daily": see the string list in the Task 65 report. Code identifiers, the `"weekly"` value, `morning-weekly-` keys and the prompt are unchanged.
- D. No logic change (see Known limitations in BRIEF.md).
- E. Recorded only (see Known limitations in BRIEF.md).
- Tests: `lib/firstRunFixes.test.ts`; `lib/groupsManager.sections.test.ts` updated for the renamed help text.

### Task 66: unsaved changes prompt
- Screens: Settings, Edit Foods, Reaction Ramp in edit mode (its "Save changes" button). Starting a ramp ("Start ramp") has no Save button and is not covered. New Cycle and Re-parse use Confirm, not Save; DayEditor's Save is a sheet on Today and History, not a Settings screen.
- What counts as edited: Settings, the fields its Save button saves (child name, appointment date, upcoming visit, morning and evening reminder). Food positions, travel day, groups and photo already save on change. Edit Foods, the whole schedule. Reaction Ramp, the drafts. Compared with the values as loaded or last saved (`snapshot`/`isDirty` in `lib/unsavedChanges.ts`); nothing edited never prompts.
- Leaving with edits shows "Save changes?" (`components/UnsavedChanges.tsx`, same look as ConfirmSheet, three stacked buttons, 16px, at least 44px): Save runs the screen's own save and leaves only if it succeeds (a failed save keeps the sheet open with the error); Discard leaves; Keep editing closes. Escape and tapping outside = Keep editing.
- Caught: in-app links including the bottom nav (one click listener on window in the capture phase, before Next's Link), the Edit Foods back button, Settings Sign out. Web only: tab close and reload get the browser's own warning (beforeunload; browsers do not allow custom text).
- Not caught: see the Task 66 report (browser or Safari back and swipe-back on the web, backgrounding or closing the iOS app, Android hardware back).
- Reaction Ramp: Save from the prompt keeps the treatment-step rule ("Include at least one treatment food before saving.").
- No new package. Tests: `lib/unsavedChanges.test.ts`; `lib/editFoods.cadence.test.ts` and `lib/manualFoods.test.ts` updated for the save refactor (`persist`).

### Task 67: open the app after email confirmation and password reset
- `ios/App/App/Info.plist`: `CFBundleURLTypes` with one entry, `CFBundleURLName` "dev.behrman.tippal", `CFBundleURLSchemes` ["tippal"]. Nothing else in the iOS project changed: no plugin, no associated domains, no entitlements. The existing SceneDelegate already passes opened URLs to Capacitor; with no App plugin nothing reads them, so the link only brings the app forward.
- `APP_OPEN_URL` "tippal://signin" and `OPEN_APP_LABEL` "Open Tip Pal" in `lib/appUrl.ts`; `components/OpenAppButton.tsx` is a plain link to it, no query string, hash or token.
- /email-confirmed: still static, no Supabase anywhere in its imports. Confirmed state: "Open Tip Pal" under the message; the web "Go to sign in" link stays as the fallback. On iPhone and iPad only (user agent, plus a touch "Macintosh" for iPadOS), confirmed state only, the page also tries the link once when it loads. Never in the expired state, never on other devices.
- /reset-password: "Open Tip Pal" in the success state only, above "Go to sign in". Button only, never opened automatically. The reset and the local-only sign-out are unchanged.
- "Check your email" after sign-up already has "Back to sign in" (unchanged).
- Release order: the scheme only works in builds that include it. Build 6 was archived without it. Push the web change together with the build that has the scheme, not before: until then, on an iPhone without that build, the automatic attempt makes Safari show an error that it cannot open the page.
- Tests: `lib/openApp.test.ts`; `lib/emailConfirmed.test.ts` and `lib/passwordReset.test.ts` updated for the new code shape.

## Build 7 (Project Owner, 2026-12-15): Tasks 68-69 and the version bump

### Task 68: Open Tip Pal button styling by device
- `components/AppReturnButtons.tsx` (no Supabase): on iPhone and iPad (the existing `isAppleMobileDevice` check, run on the client) "Open Tip Pal" is the blue primary button and "Go to sign in" is grey secondary (`--color-primary-border` background, primary text). On every other device "Open Tip Pal" is hidden and "Go to sign in" stays the blue primary button. Until the page has loaded in a browser the check is false, so the static HTML shows only the blue "Go to sign in".
- /email-confirmed: the message component now renders "Go to sign in" too (moved from the page, still in every state). Confirmed: the device rule above. Expired: only the blue "Go to sign in", as before. The automatic open attempt is unchanged. Still static, no Supabase.
- /reset-password: the success state uses the same buttons. The reset, the local-only sign-out and the other states are unchanged.
- Tests: `lib/openApp.test.ts` (both device cases, link has no query string, hash or token); `lib/emailConfirmed.test.ts` and `lib/passwordReset.test.ts` updated for the moved link.

### Task 69: Settings Save in the header
- `app/settings/page.tsx`: the Save button moves into the orange header, right of "Settings", same style and labels as Edit Foods (white, semibold, 44px tall; "Save", "Saving…", "Saved"). The bottom Save button is removed. A failed save shows at the top of the page, under the header (Edit Foods shows its error in the same place). The save itself (`saveOtherFields`) and the unsaved-changes prompt are unchanged.
- Tests: `lib/settingsHeaderSave.test.ts`.

### Build 7 version bump
- `CURRENT_PROJECT_VERSION` 6 to 7 (both configurations); `MARKETING_VERSION` stays 1.0. iOS project differences from build 6 (tag `build-6`): the "tippal" URL scheme in Info.plist (Task 67) and the build number only; no entitlements, same two plugins (splash-screen 7.0.5, status-bar 7.0.6).
- Release order (Task 67): push main together with build 7, not before, so the web "Open Tip Pal" link never runs ahead of a build that has the scheme.

### Task 70: confirm password on sign-up (build 7, build number unchanged)
- `app/login/page.tsx`, sign-up form only: a "Confirm password" field directly under the password field's "At least 8 characters" hint. Both fields: 16px text, at least 44px tall, `autoComplete="new-password"` (iOS can suggest a strong password and fill both), and an `aria-label` ("Password", "Confirm password"). Sign-in, forgot password and the reset page are unchanged.
- `signUpFormError` in `lib/signUp.ts` runs the checks in order before Supabase: 18 or older, then the minimum length (Task 58), then the two fields match. Any failure shows its message and returns without calling Supabase.
- Mismatch message: the shared `PASSWORDS_DONT_MATCH_TEXT` in `lib/passwordRules.ts`, changed to "Passwords do not match." It was "The two passwords don't match. Type the same password in both fields.", so the reset page now shows the shorter text too (one copy, used by both).
- The confirm value lives only in the form's state and the check; it is not sent, stored or logged.
- Tests: `lib/signUpConfirm.test.ts`; `lib/signUpPassword.test.ts`, `lib/signUp.test.ts` and `lib/consentAtParse.test.ts` updated for the shared check.

## Task 71 (Project Owner, 2026-12-15, found in TestFlight build 7): medications and the Settings unsaved changes prompt
Not pushed, build number stays 7, no schema change, parse logic and AI prompt unchanged.

### Investigation
- Medications are stored in `schedules.parsed_data.medications` (JSON array of `{ name, dose, unit, frequency }`, `frequency` free text). They come from the parse (`lib/server/parseCore.ts` prompt, `lib/server/pickSchedule.ts` keeps `frequency` up to 60 characters) and from manual entry on Edit Foods (`lib/manualFoods.ts`, blank means "once daily"). Re-parse and New Cycle keep the current list unless the user opts in per difference (Task 53, `lib/medications.ts`).
- Before Task 71, Settings showed no medications at all. Edit Foods (reached from Settings) showed name, dose and unit; frequency was not shown or editable and there was no delete.
- "Times per day" path: entered as free text ("How often") on the Edit Foods add form or "Frequency" on the parse review, saved unchanged in `parsed_data`, read back only through `getMedicationSessions` (`lib/schedule.ts:246`), which decides morning, evening or both for Today, the day editor and History. It recognised only "twice", "bid", "2x" and "2 times"; "2 per day", "2 a day", "2/day", "2 x daily", "two times a day", "every 12 hours" fell through to morning only, and "morning and evening" or "AM and PM" to evening only. The saved text was right; it was read as once a day, and no screen showed the stored frequency to correct it.
- Regression check against tag `build-6`: `lib/schedule.ts`, `lib/manualFoods.ts`, `lib/supabase.ts` and `lib/types.ts` are identical. Task 66 and Task 69 changed how Settings saves is triggered (header button, prompt) but not what `saveOtherFields` stores; not a regression.
- Settings audit: stored only by Save were child name, next appointment, upcoming visit, morning and evening reminder (web only) — all five were already tracked by the prompt. Saved on change: photo add/remove, travel day, treatment food position, food groups, cancel reaction ramp, reminders on/off. No Save field was untracked, so the 2 to 1 problem was not a tracking gap. The missing prompt on a bottom nav tap could not be reproduced from code or tests (web and `capacitor://localhost` both resolve the nav links and open the sheet); needs the exact field and steps on the phone.

### A. Times per day
- `lib/medicationTimes.ts`: a fixed choice, "1 per day (morning)" ("once daily"), "1 per day (evening)" ("once daily in the evening"), "2 per day (morning and evening)" ("twice daily"). Used on the Edit Foods add form, the parse review (`components/ScheduleReview.tsx`) and the new medication rows. A parsed wording that already means the chosen value is kept as written.
- `getMedicationSessions` also reads two or more a day in common wordings as morning and evening (three or more a day is shown as both sessions; Today has two).

### B. Settings fields tracked by the prompt
- `lib/settingsFields.ts` lists the fields stored only by Save (`SettingsSaveFields`); `editedFields` and the loaded snapshot use that type, so a new Save field cannot be left out of the prompt. Medications are added by C.

### C. Edit and delete medications
- `components/MedicationRows.tsx`: name, dose, unit, times per day and Delete for each medication, on Settings (new Medications section) and Edit Foods. Delete asks "Delete [name]? This removes it from your schedule." with Delete and Cancel. Changes need Save on both screens and count for the prompt. Save checks every medication has a name and a dose and that names are unique across the plan. Settings reads the schedule fresh at Save and changes only the medication list.
- Dose history: `dose_log` rows are never changed. Rows created since 2026-09-16 keep the schedule from their first check (`schedule_snapshot`), so past days, and today once anything is checked, still count the old list. Older rows without a snapshot are judged against the current schedule, so after an edit or delete their History status can change (for example a deleted medication no longer counts). Check marks are keyed by name and session (`morning-med-Name`), so a rename or a move from 2 to 1 per day leaves today's old check marks unused.
- Reminders: per session (morning and evening times), not per medication, web push only. Editing or deleting a medication does not change them.

## Build 8 (Project Owner, 2026-12-15): Task 72 and the version bump

### Task 72: note when a medication checked today is changed
- `lib/medicationEdit.ts`: `CHECKED_TODAY_NOTE` ("You already checked this one today. Changing its name or times per day means today's check marks no longer count, so it may look not given."), `medCheckedToday` (a true `morning-med-Name` or `evening-med-Name` in today's dose log row), `editsNeedingNote` (saved medications checked today whose name or times per day the edit changes; a wording change that keeps the same sessions, dose and unit do not count).
- Today's check marks: today's `dose_log` row (`fetchDoseLogDaysInRange(today, today)`), the same source Today uses; read failure means no note.
- Delete: the confirmation shows the note under "Delete [name]? This removes it from your schedule." when that medication is checked today. Delete still deletes.
- Save (Settings header Save, Edit Foods Save, and Save in the "Save changes?" sheet): after the medication checks, if any edit needs the note, a sheet shows it with Save and Cancel. Save goes on; Cancel saves nothing (from the "Save changes?" sheet it stays open with "Not saved.", so Discard and Keep editing remain).
- Rows are matched to the saved list by position, with deleted rows taken out (`keptRows`), so a rename is told apart from a delete; rows added on the screen are new and never noted. A deleted medication is noted once, in the delete confirmation, not again at Save.
- Tests: `lib/checkedTodayNote.test.ts`; `lib/settingsUnsaved.test.ts` updated for the new props.

### Build 8 version bump
- `CURRENT_PROJECT_VERSION` 7 to 8 (both configurations); `MARKETING_VERSION` stays 1.0. iOS project differences from tag `build-7`: the build number only.
