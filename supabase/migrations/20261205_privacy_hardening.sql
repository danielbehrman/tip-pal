-- Build 6 privacy hardening (Task 36, 2026-12-05).
-- Apply at release, BEFORE the build 6 web deploy (see BRIEF.md release order).
-- Deletes no rows and rewrites no existing data. Every change below can be
-- reverted with the statements in 20261205_privacy_hardening_revert.sql.

begin;

-- D1. No family data readable without signing in.
-- families and dose_log each had an anon SELECT policy with USING (true).
drop policy if exists anon_read_families on public.families;
drop policy if exists anon_read_dose_log on public.dose_log;
revoke all on all tables in schema public from anon;

-- D2. A user cannot change which family they belong to.
-- The UPDATE policy on profiles only checks auth.uid() = id, so family_id was
-- writable. Limit updates to the columns the app edits.
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name, morning_reminder, evening_reminder, reminder_timezone)
  on public.profiles to authenticated;

-- Push subscriptions must point at the user's own family (reminders name the child).
drop policy if exists user_manage_subscriptions on public.push_subscriptions;
create policy user_manage_subscriptions on public.push_subscriptions
  for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and family_id = (select p.family_id from public.profiles p where p.id = auth.uid())
  );

-- D8. AI consent, stored with the server time and the version of the text shown.
alter table public.profiles
  add column if not exists ai_consent text check (ai_consent in ('granted', 'declined')),
  add column if not exists ai_consent_version text,
  add column if not exists ai_consent_at timestamptz;

create or replace function public.record_ai_consent(p_choice text, p_version text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  if p_choice is null or p_choice not in ('granted', 'declined') then
    raise exception 'invalid choice';
  end if;
  if p_version is null or length(p_version) = 0 or length(p_version) > 64 then
    raise exception 'invalid version';
  end if;
  update public.profiles
     set ai_consent = p_choice, ai_consent_version = p_version, ai_consent_at = now()
   where id = auth.uid();
end;
$$;
revoke all on function public.record_ai_consent(text, text) from public, anon;
grant execute on function public.record_ai_consent(text, text) to authenticated;

-- The sign-up answer arrives as user metadata; store it when the profile is created.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  new_family_id uuid;
  v_choice text;
  v_version text;
begin
  new_family_id := gen_random_uuid();
  v_choice := NEW.raw_user_meta_data ->> 'ai_consent';
  v_version := left(NEW.raw_user_meta_data ->> 'ai_consent_version', 64);
  if v_choice is null or v_choice not in ('granted', 'declined') or v_version is null or v_version = '' then
    v_choice := null;
    v_version := null;
  end if;
  insert into public.families (id, name, created_at, previous_cycles)
  values (new_family_id, '', now(), '[]'::jsonb);
  insert into public.profiles (id, family_id, display_name, created_at, ai_consent, ai_consent_version, ai_consent_at)
  values (NEW.id, new_family_id, '', now(), v_choice, v_version, case when v_choice is null then null else now() end);
  return NEW;
end;
$$;

-- D5. Onboarding no longer depends on a child name. The app treats
-- "onboarded_at is set OR a name is set" as onboarded, so no backfill.
alter table public.families add column if not exists onboarded_at timestamptz;

-- D3. Parse rate limit. Holds only a user id and a time, never text.
-- Server-only: RLS on and no policies, so only the service role reads or writes.
create table if not exists public.parse_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists parse_events_user_time on public.parse_events (user_id, created_at);
alter table public.parse_events enable row level security;
revoke all on public.parse_events from anon, authenticated;
grant select, insert, delete on public.parse_events to service_role;
grant usage on sequence public.parse_events_id_seq to service_role;

-- D4. Photos are private. Each family reads and writes only its own folder.
update storage.buckets set public = false where id = 'avatars';
drop policy if exists "Authenticated can upload avatars" on storage.objects;
drop policy if exists "Authenticated can update avatars" on storage.objects;
drop policy if exists avatars_own_family_select on storage.objects;
drop policy if exists avatars_own_family_insert on storage.objects;
drop policy if exists avatars_own_family_update on storage.objects;
drop policy if exists avatars_own_family_delete on storage.objects;

create policy avatars_own_family_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select p.family_id::text from public.profiles p where p.id = auth.uid()));
create policy avatars_own_family_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select p.family_id::text from public.profiles p where p.id = auth.uid()));
create policy avatars_own_family_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select p.family_id::text from public.profiles p where p.id = auth.uid()))
  with check (bucket_id = 'avatars'
              and (storage.foldername(name))[1] = (select p.family_id::text from public.profiles p where p.id = auth.uid()));
create policy avatars_own_family_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars'
         and (storage.foldername(name))[1] = (select p.family_id::text from public.profiles p where p.id = auth.uid()));

commit;
