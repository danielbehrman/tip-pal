// Tests the fix-round migrations away from production, on top of the privacy
// migration that production already has (applied 2026-12-06):
//   supabase/migrations/20261206_dose_log_delete_policy.sql   (bug 5)
//   supabase/migrations/20261206_revoke_handle_new_user.sql   (bug 8)
// PGlite with stub auth and storage schemas; proves the SQL and the rules, not Supabase.
//
// Run: PGLITE_PATH=/path/to/node_modules/@electric-sql/pglite/dist/index.js node scripts/test-migration/fix-round.mjs
import { readFileSync } from "node:fs"
import { join, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import { A_USER, B_USER, A_FAM, B_FAM, BASE, as, checker } from "./base.mjs"

const { PGlite } = await import(process.env.PGLITE_PATH ?? "@electric-sql/pglite")
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const read = f => readFileSync(join(root, "supabase/migrations", f), "utf8")
const { check, finish } = checker()

const db = new PGlite()
await db.exec(BASE)
await db.exec(read("20261205_privacy_hardening.sql"))
// Production's default grants on functions (read 2026-12-06): anon and authenticated can execute.
await db.exec("grant execute on function public.handle_new_user() to anon, authenticated;")
await db.exec(`insert into public.dose_log (family_id, week, day) values ('${A_FAM}', 1, 2), ('${A_FAM}', 1, 3)`)

// Before
let r = await as(db, "authenticated", A_USER, "delete from public.dose_log returning id")
check("before: a user's delete removes nothing (reproduces bug 5)", !r.error && r.rows.length === 0, JSON.stringify(r))
r = await db.query("select has_function_privilege('anon', 'public.handle_new_user()', 'execute') a, has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') u")
check("before: anon and authenticated can execute handle_new_user (reproduces bug 8)", r.rows[0].a && r.rows[0].u, JSON.stringify(r.rows))

// Apply both, twice
for (const f of ["20261206_dose_log_delete_policy.sql", "20261206_revoke_handle_new_user.sql"]) {
  for (const n of [1, 2]) {
    try { await db.exec(read(f)); check(`${f} applies (run ${n})`, true) }
    catch (e) { await db.exec("rollback").catch(() => {}); check(`${f} applies (run ${n})`, false, e.message) }
  }
}

// Bug 5
r = await as(db, "authenticated", A_USER, `delete from public.dose_log where family_id = '${B_FAM}' returning id`)
check("bug 5: a user cannot delete another family's days", r.rows.length === 0, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, `delete from public.dose_log where family_id = '${A_FAM}' and day = 2 returning id`)
check("bug 5: deleting chosen days of your own family works", !r.error && r.rows.length === 1, JSON.stringify(r))
r = await as(db, "authenticated", A_USER, "delete from public.dose_log returning family_id")
check("bug 5: delete-all removes only your own family's days", r.rows.length === 2 && r.rows.every(x => x.family_id === A_FAM), JSON.stringify(r))
r = await db.query(`select count(*)::int n from public.dose_log where family_id = '${B_FAM}'`)
check("bug 5: the other family's days are untouched", r.rows[0].n === 1, JSON.stringify(r.rows))
r = await as(db, "anon", null, "delete from public.dose_log returning id")
check("bug 5: anon cannot delete", !!r.error || r.rows.length === 0, JSON.stringify(r))
r = await as(db, "authenticated", B_USER, "select count(*)::int n from public.dose_log")
check("bug 5: reads unchanged (own family only)", r.rows[0]?.n === 1, JSON.stringify(r))

// Bug 8
r = await db.query("select has_function_privilege('anon', 'public.handle_new_user()', 'execute') a, has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') u")
check("bug 8: anon and authenticated can no longer execute handle_new_user", !r.rows[0].a && !r.rows[0].u, JSON.stringify(r.rows))
// Sign-up as a role with insert rights on auth.users but no EXECUTE on the function (like Supabase's auth service).
await db.exec("create role auth_service nologin; grant usage on schema auth to auth_service; grant insert on auth.users to auth_service;")
await db.exec("set role auth_service;")
let err = null
try { await db.query(`insert into auth.users (id, raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000dd', '{"ai_consent":"granted","ai_consent_version":"2026-12-05.1","adult_confirmed":true}')`) }
catch (e) { err = e.message }
await db.exec("reset role;")
r = await db.query("select family_id, ai_consent from public.profiles where id = '00000000-0000-0000-0000-0000000000dd'")
check("bug 8: sign-up still creates the profile and family through the trigger", !err && r.rows.length === 1 && !!r.rows[0].family_id && r.rows[0].ai_consent === "granted", err ?? JSON.stringify(r.rows))
r = await db.query("select has_function_privilege('authenticated', 'public.record_ai_consent(text, text)', 'execute') u")
check("bug 8: record_ai_consent is still callable by signed-in users", r.rows[0].u === true, JSON.stringify(r.rows))

finish()
