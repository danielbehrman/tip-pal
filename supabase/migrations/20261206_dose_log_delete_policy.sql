-- Fix round bug 5 (2026-12-06): History bulk delete removed nothing.
-- dose_log had INSERT, SELECT and UPDATE policies scoped to the user's family and a
-- DELETE grant for authenticated, but no DELETE policy, so row level security hid
-- every row from DELETE. This adds the missing policy with the same family check.
-- It deletes nothing itself. NOT APPLIED: run at release with the Project Owner's go.
begin;

drop policy if exists auth_delete_dose_log on public.dose_log;
create policy auth_delete_dose_log on public.dose_log
  for delete to authenticated
  using (family_id = (select profiles.family_id from public.profiles where profiles.id = auth.uid()));

commit;
