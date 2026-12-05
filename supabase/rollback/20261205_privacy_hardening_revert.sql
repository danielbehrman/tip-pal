-- Emergency rollback for 20261205_privacy_hardening.sql. NOT a migration: run by hand only.
-- WARNING: this reopens the privacy holes (anon reads of families and dose_log,
-- writable family_id, public photos). Use only if build 6 cannot be fixed forward.
-- New columns and the parse_events table are kept (dropping them would delete data).
begin;
create policy anon_read_families on public.families for select to anon using (true);
create policy anon_read_dose_log on public.dose_log for select to anon using (true);
grant all on all tables in schema public to anon;
revoke select, insert, update, delete on public.parse_events from anon;

grant insert, update, delete on public.profiles to authenticated;

drop policy if exists user_manage_subscriptions on public.push_subscriptions;
create policy user_manage_subscriptions on public.push_subscriptions
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

drop function if exists public.record_ai_consent(text, text);

create or replace function public.handle_new_user()
returns trigger as $$
declare
  new_family_id uuid;
begin
  new_family_id := gen_random_uuid();
  insert into public.families (id, name, created_at, previous_cycles)
  values (new_family_id, '', now(), '[]'::jsonb);
  insert into public.profiles (id, family_id, display_name, created_at)
  values (NEW.id, new_family_id, '', now());
  return NEW;
end;
$$ language plpgsql security definer;

update storage.buckets set public = true where id = 'avatars';
drop policy if exists avatars_own_family_select on storage.objects;
drop policy if exists avatars_own_family_insert on storage.objects;
drop policy if exists avatars_own_family_update on storage.objects;
drop policy if exists avatars_own_family_delete on storage.objects;
create policy "Authenticated can upload avatars" on storage.objects
  for insert to authenticated with check (bucket_id = 'avatars');
create policy "Authenticated can update avatars" on storage.objects
  for update to authenticated using (bucket_id = 'avatars') with check (bucket_id = 'avatars');
commit;
