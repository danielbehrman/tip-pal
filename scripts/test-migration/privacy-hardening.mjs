// Tests supabase/migrations/20261205_privacy_hardening.sql away from production.
// Runs in PGlite (in-memory Postgres) against a schema rebuilt from production's
// catalog (tables, grants and policies as read on 2026-12-05) with stub auth and
// storage schemas. Proves the SQL runs and the rules behave; it is not Supabase.
//
// Run: PGLITE_PATH=/path/to/node_modules/@electric-sql/pglite/dist/index.js node scripts/test-migration/privacy-hardening.mjs
import { readFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"

const { PGlite } = await import(process.env.PGLITE_PATH ?? "@electric-sql/pglite")
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const migration = readFileSync(join(root, "supabase/migrations/20261205_privacy_hardening.sql"), "utf8")
const rollback = readFileSync(join(root, "supabase/rollback/20261205_privacy_hardening_revert.sql"), "utf8")

import { A_USER, B_USER, A_FAM, B_FAM, BASE, as } from "./base.mjs"

let failures = 0
const results = []
function check(name, ok, detail = "") {
  results.push(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  (${detail})`}`)
  if (!ok) failures++
}

const db = new PGlite()
await db.exec(BASE)

// Before: the harness reproduces the production holes.
let r = await as(db, "anon", null, "select id from public.families")
check("before: anon can read every family (reproduces the hole)", r.rows.length === 2, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `update public.profiles set family_id = '${B_FAM}' where id = '${A_USER}' returning id`)
check("before: a user can move to another family (reproduces the hole)", r.rows.length === 1, JSON.stringify(r))
await db.exec(`update public.profiles set family_id = '${A_FAM}' where id = '${A_USER}'`)

// Apply
try {
  await db.exec(migration)
  check("migration applies cleanly", true)
} catch (e) {
  await db.exec("rollback").catch(() => {})
  check("migration applies cleanly", false, e.message)
  console.log(results.join("\n")); process.exit(1)
}
try {
  await db.exec(migration)
  check("migration can run twice without error", true)
} catch (e) {
  await db.exec("rollback").catch(() => {})
  check("migration can run twice without error", false, e.message)
}

// D1
for (const t of ["families", "dose_log", "profiles", "schedules", "dose_state", "push_subscriptions", "treatment_food_progress", "parse_events"]) {
  r = await as(db, "anon", null, `select * from public.${t}`)
  check(`D1: anon reads nothing from ${t}`, r.rows.length === 0, JSON.stringify(r).slice(0, 120))
}
r = await as(db, "authenticated", A_USER, "select id from public.families")
check("D1: a signed-in user sees only their own family", r.rows.length === 1 && r.rows[0].id === A_FAM, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, "select family_id from public.dose_log")
check("D1: a signed-in user sees only their own dose log", r.rows.length === 1 && r.rows[0].family_id === A_FAM, JSON.stringify(r))

// D2
r = await as(db, "authenticated", A_USER, `update public.profiles set family_id = '${B_FAM}' where id = '${A_USER}'`)
check("D2: changing family_id is refused", !!r.error && /permission denied/.test(r.error), JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `update public.profiles set morning_reminder = '07:30', reminder_timezone = 'America/Los_Angeles' where id = '${A_USER}' returning id`)
check("D2: reminder settings still save", !r.error && r.rows.length === 1, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `update public.profiles set ai_consent = 'granted' where id = '${A_USER}'`)
check("D2/D8: consent columns cannot be written directly", !!r.error, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `insert into public.profiles (id, family_id) values (gen_random_uuid(), '${B_FAM}')`)
check("D2: a user cannot insert a profile into another family", !!r.error, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `update public.families set name = 'x' where id = '${B_FAM}' returning id`)
check("D2: a user cannot write another family", r.rows.length === 0, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `update public.families set visit_number = '12' where id = '${A_FAM}' returning id`)
check("app writes to own family still work", r.rows.length === 1 && !r.error, JSON.stringify(r))

// Push subscriptions
r = await as(db, "authenticated", A_USER, `insert into public.push_subscriptions (user_id, family_id, endpoint) values ('${A_USER}', '${B_FAM}', 'e')`)
check("push: cannot subscribe to another family's reminders", !!r.error, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `insert into public.push_subscriptions (user_id, family_id, endpoint) values ('${A_USER}', '${A_FAM}', 'e') returning id`)
check("push: own family subscription still works", !r.error && r.rows.length === 1, JSON.stringify(r))

// D8 consent
r = await as(db, "authenticated", A_USER, "select public.record_ai_consent('granted', '2026-12-05.1')")
check("D8: record_ai_consent works for a signed-in user", !r.error, JSON.stringify(r))
r = await db.query(`select ai_consent, ai_consent_version, ai_consent_at from public.profiles where id = '${A_USER}'`)
check("D8: consent stored with version and server time", r.rows[0].ai_consent === "granted" && r.rows[0].ai_consent_version === "2026-12-05.1" && !!r.rows[0].ai_consent_at, JSON.stringify(r.rows))
r = await as(db, "authenticated", A_USER, "select public.record_ai_consent('maybe', 'v')")
check("D8: an invalid choice is refused", !!r.error, JSON.stringify(r))
r = await as(db, "anon", null, "select public.record_ai_consent('granted', 'v')")
check("D8: anon cannot record consent", !!r.error, JSON.stringify(r))
await db.query(`insert into auth.users (id, raw_user_meta_data) values (gen_random_uuid(), '{"ai_consent":"declined","ai_consent_version":"2026-12-05.1"}')`)
r = await db.query(`select ai_consent, ai_consent_version, ai_consent_at from public.profiles where ai_consent = 'declined'`)
check("D8: sign-up answer is stored by the trigger", r.rows.length === 1 && r.rows[0].ai_consent_version === "2026-12-05.1" && !!r.rows[0].ai_consent_at, JSON.stringify(r.rows))
await db.query(`insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000cc', '{"ai_consent":"yes please"}')`)
r = await db.query(`select ai_consent, ai_consent_version, ai_consent_at, family_id from public.profiles where id = '00000000-0000-0000-0000-0000000000cc'`)
check("D8: bad sign-up metadata stores no answer, profile and family still created", r.rows.length === 1 && r.rows[0].ai_consent === null && r.rows[0].ai_consent_at === null && !!r.rows[0].family_id, JSON.stringify(r.rows))

// D5
r = await as(db, "authenticated", A_USER, `update public.families set onboarded_at = now() where id = '${A_FAM}' returning id`)
check("D5: onboarded_at exists and the family can set it", r.rows.length === 1, JSON.stringify(r))

// D3 parse_events
r = await as(db, "authenticated", A_USER, `insert into public.parse_events (user_id) values ('${A_USER}')`)
check("D3: users cannot write parse_events", !!r.error, JSON.stringify(r))
r = await as(db, "service_role", null, `insert into public.parse_events (user_id) values ('${A_USER}') returning id`)
check("D3: the server (service role) can write parse_events", !r.error && r.rows.length === 1, JSON.stringify(r))

// D4 photos
r = await db.query("select public from storage.buckets where id = 'avatars'")
check("D4: avatars bucket is private", r.rows[0].public === false, JSON.stringify(r.rows))
r = await as(db, "authenticated", A_USER, "select name from storage.objects")
check("D4: a user sees only their family's photo", r.rows.length === 1 && r.rows[0].name.startsWith(A_FAM), JSON.stringify(r))
r = await as(db, "anon", null, "select name from storage.objects")
check("D4: anon sees no photos", r.rows.length === 0, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `insert into storage.objects (bucket_id, name) values ('avatars', '${B_FAM}/avatar.jpg')`)
check("D4: a user cannot upload into another family's folder", !!r.error, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `delete from storage.objects where name like '${B_FAM}/%' returning id`)
check("D4: a user cannot delete another family's photo", r.rows.length === 0, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `delete from storage.objects where name like '${A_FAM}/%' returning id`)
check("D12/D5: a user can delete their own family's photo", r.rows.length === 1, JSON.stringify(r))

// Nothing deleted, nothing rewritten
r = await db.query("select count(*)::int n from public.families")
check("no rows deleted: families", r.rows[0].n === 4, JSON.stringify(r.rows))
r = await db.query(`select child_photo_url from public.families where id = '${A_FAM}'`)
check("no rows rewritten: old photo URL left as is", r.rows[0].child_photo_url.includes("/public/avatars/"), JSON.stringify(r.rows))

// Rollback script runs
try {
  await db.exec(rollback)
  r = await as(db, "anon", null, "select id from public.families")
  check("rollback script runs and restores the old behaviour", r.rows.length >= 2, JSON.stringify(r))
} catch (e) {
  check("rollback script runs and restores the old behaviour", false, e.message)
}

console.log(results.join("\n"))
console.log(`\n${results.length - failures} passed, ${failures} failed`)
process.exit(failures ? 1 : 0)
