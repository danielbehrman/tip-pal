// D12: Delete Account. Order matters so a failure can be retried:
// 1. push subscriptions, 2. photos (last member only), 3. the whole family (last
// member only; cascades to profiles, schedules, dose_state, dose_log,
// treatment_food_progress, push_subscriptions) or just this user's profile,
// 4. the sign-in itself (cascades parse_events and push_subscriptions).
// profiles has no foreign key to auth.users, so a member who leaves a shared
// family has their profile deleted explicitly in step 3.
// A retry after step 3 has no profile, so the profile is optional here.
import type { SupabaseClient } from "@supabase/supabase-js"

export type DeleteOutcome =
  | { ok: true; familyDeleted: boolean }
  | { ok: false; error: string }

export async function deleteAccountData(admin: SupabaseClient, userId: string): Promise<DeleteOutcome> {
  const fail = (error: string): DeleteOutcome => ({ ok: false, error })

  const { data: profile } = await admin.from("profiles").select("family_id").eq("id", userId).maybeSingle()
  const familyId = (profile?.family_id as string | undefined) ?? null

  let familyDeleted = false
  if (familyId) {
    const { count, error: countError } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("family_id", familyId)
    if (countError) return fail("Couldn't delete your account. Nothing was removed. Try again.")
    const lastMember = (count ?? 0) <= 1

    const { error: pushError } = await admin.from("push_subscriptions").delete().eq("user_id", userId)
    if (pushError) return fail("Couldn't delete your account. Try again.")

    if (lastMember) {
      const bucket = admin.storage.from("avatars")
      const { data: files, error: listError } = await bucket.list(familyId)
      if (listError) return fail("Couldn't delete your photo. Nothing else was removed. Try again.")
      if (files?.length) {
        const { error: removeError } = await bucket.remove(files.map(f => `${familyId}/${f.name}`))
        if (removeError) return fail("Couldn't delete your photo. Nothing else was removed. Try again.")
      }
      const { error: famError } = await admin.from("families").delete().eq("id", familyId)
      if (famError) return fail("Couldn't delete your data. Try again.")
      familyDeleted = true
    } else {
      const { error: profError } = await admin.from("profiles").delete().eq("id", userId)
      if (profError) return fail("Couldn't delete your account. Try again.")
    }
  }

  const { error: delError } = await admin.auth.admin.deleteUser(userId)
  if (delError) return fail("Your data was deleted, but your sign-in was not. Try again to finish.")

  return { ok: true, familyDeleted }
}
