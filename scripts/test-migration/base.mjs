// Shared setup for the migration tests: a schema rebuilt from production's catalog
// (tables, grants and policies as read on 2026-12-05) with stub auth and storage
// schemas, seeded with two test families. PGlite, not Supabase.
export const A_USER = "00000000-0000-0000-0000-00000000000a"
export const B_USER = "00000000-0000-0000-0000-00000000000b"
export const A_FAM = "10000000-0000-0000-0000-00000000000a"
export const B_FAM = "10000000-0000-0000-0000-00000000000b"

export const BASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id bigint generated always as identity primary key, bucket_id text, name text);
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role;
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;

create table public.families (id uuid primary key, name text, created_at timestamptz default now(), next_appointment_date date,
  food_groups jsonb not null default '[]', previous_cycles jsonb, visit_number text, child_name text, child_photo_url text,
  reaction_ramp jsonb, previous_ramps jsonb, flies_to_appointments boolean);
create table public.profiles (id uuid primary key, family_id uuid references public.families on delete cascade, display_name text,
  created_at timestamptz default now(), morning_reminder time, evening_reminder time, reminder_timezone text);
create table public.dose_log (id uuid primary key default gen_random_uuid(), family_id uuid references public.families on delete cascade, week int, day int);
create table public.dose_state (family_id uuid primary key references public.families on delete cascade, current_week int);
create table public.schedules (id uuid primary key default gen_random_uuid(), family_id uuid unique references public.families on delete cascade, parsed_data jsonb);
create table public.push_subscriptions (id uuid primary key default gen_random_uuid(), user_id uuid references auth.users on delete cascade,
  family_id uuid references public.families on delete cascade, endpoint text);
create table public.treatment_food_progress (family_id uuid references public.families on delete cascade, food_name text);
do $$ declare t text; begin
  foreach t in array array['families','profiles','dose_log','dose_state','schedules','push_subscriptions','treatment_food_progress'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant all on public.%I to anon, authenticated, service_role', t);
  end loop; end $$;

-- Production policies as read on 2026-12-05
create policy anon_read_dose_log on public.dose_log for select to anon using (true);
create policy auth_insert_dose_log on public.dose_log for insert with check (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy auth_read_dose_log on public.dose_log for select using (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy auth_update_dose_log on public.dose_log for update using (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy auth_family_dose_state on public.dose_state for all using (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid())) with check (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy "Authenticated users can update their own family" on public.families for update using (id = (select profiles.family_id from profiles where profiles.id = auth.uid())) with check (id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy anon_read_families on public.families for select to anon using (true);
create policy auth_read_own_family on public.families for select using (id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy users_can_update_own_profile on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
create policy users_own_profile on public.profiles for select using (auth.uid() = id);
create policy user_manage_subscriptions on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy auth_family_schedules on public.schedules for all using (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid())) with check (family_id = (select profiles.family_id from profiles where profiles.id = auth.uid()));
create policy "Authenticated can upload avatars" on storage.objects for insert to authenticated with check (bucket_id = 'avatars');
create policy "Authenticated can update avatars" on storage.objects for update to authenticated using (bucket_id = 'avatars') with check (bucket_id = 'avatars');
insert into storage.buckets values ('avatars', 'avatars', true);

create function public.handle_new_user() returns trigger as $$
declare new_family_id uuid;
begin
  new_family_id := gen_random_uuid();
  insert into public.families (id, name, created_at, previous_cycles) values (new_family_id, '', now(), '[]'::jsonb);
  insert into public.profiles (id, family_id, display_name, created_at) values (NEW.id, new_family_id, '', now());
  return NEW;
end; $$ language plpgsql security definer;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Seed two families (test data only)
alter table auth.users disable trigger on_auth_user_created;
insert into auth.users (id) values ('${A_USER}'), ('${B_USER}');
alter table auth.users enable trigger on_auth_user_created;
insert into public.families (id, name, child_name, child_photo_url) values
  ('${A_FAM}', 'A', 'Alpha', 'https://x/storage/v1/object/public/avatars/${A_FAM}/avatar.jpg'),
  ('${B_FAM}', 'B', 'Bravo', null);
insert into public.profiles (id, family_id) values ('${A_USER}', '${A_FAM}'), ('${B_USER}', '${B_FAM}');
insert into public.dose_log (family_id, week, day) values ('${A_FAM}', 1, 1), ('${B_FAM}', 2, 3);
insert into storage.objects (bucket_id, name) values ('avatars', '${A_FAM}/avatar.jpg'), ('avatars', '${B_FAM}/avatar.png');
`

export async function as(db, role, sub, sql, params) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`)
  try {
    const r = await db.query(sql, params)
    return { rows: r.rows, error: null }
  } catch (e) {
    return { rows: [], error: e.message }
  } finally {
    await db.exec("reset role;")
  }
}


export function checker() {
  let failures = 0
  const results = []
  return {
    check(name, ok, detail = "") {
      results.push(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  (${detail})`}`)
      if (!ok) failures++
    },
    finish() {
      console.log(results.join("\n"))
      console.log(`\n${results.length - failures} passed, ${failures} failed`)
      process.exit(failures ? 1 : 0)
    },
  }
}
