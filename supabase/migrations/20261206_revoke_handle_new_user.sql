-- Fix round bug 8 (2026-12-06): public.handle_new_user() (security definer, returns
-- trigger) had EXECUTE granted to PUBLIC, anon and authenticated by default, so the
-- API exposed it. It only ever needs to run as the auth.users insert trigger, and
-- Postgres does not check EXECUTE when a trigger fires, so sign-up keeps working.
-- NOT APPLIED: run at release with the Project Owner's go.
begin;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

commit;
