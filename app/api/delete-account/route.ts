import { NextRequest, NextResponse } from "next/server"
import { corsHeaders, preflight } from "@/lib/server/cors"
import { adminClient, bearerToken } from "@/lib/server/auth"
import { deletionEmail, sendEmail } from "@/lib/server/email"

export async function OPTIONS(req: NextRequest) {
  return preflight(req)
}

// D12: Delete Account. Order matters so a failure can be retried:
// 1. photos, 2. push subscriptions, 3. the family's data (only when no other
// member remains) or just this user's profile, 4. the sign-in itself.
// A retry after step 3 has no profile, so the profile is optional here.
// 5. A confirmation email, best effort, only after the sign-in is gone: a failed
// email never blocks or undoes the deletion; the app is told whether it was sent.
export async function POST(req: NextRequest) {
  const cors = corsHeaders(req)
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: cors })

  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) return fail(500, "Server is not configured")
  const token = bearerToken(req.headers.get("authorization"))
  if (!token) return fail(401, "Sign in required")
  const admin = adminClient()
  const { data: userData, error: userError } = await admin.auth.getUser(token)
  if (userError || !userData.user) return fail(401, "Sign in required")
  const userId = userData.user.id
  const email = userData.user.email ?? ""

  const { data: profile } = await admin.from("profiles").select("family_id").eq("id", userId).maybeSingle()
  const familyId = (profile?.family_id as string | undefined) ?? null

  let familyDeleted = false
  if (familyId) {
    const { count, error: countError } = await admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .eq("family_id", familyId)
    if (countError) return fail(500, "Couldn't delete your account. Nothing was removed. Try again.")
    const lastMember = (count ?? 0) <= 1

    const { error: pushError } = await admin.from("push_subscriptions").delete().eq("user_id", userId)
    if (pushError) return fail(500, "Couldn't delete your account. Try again.")

    if (lastMember) {
      const bucket = admin.storage.from("avatars")
      const { data: files, error: listError } = await bucket.list(familyId)
      if (listError) return fail(500, "Couldn't delete your photo. Nothing else was removed. Try again.")
      if (files?.length) {
        const { error: removeError } = await bucket.remove(files.map(f => `${familyId}/${f.name}`))
        if (removeError) return fail(500, "Couldn't delete your photo. Nothing else was removed. Try again.")
      }
      // Cascades to profiles, schedules, dose_state, dose_log, treatment_food_progress, push_subscriptions.
      const { error: famError } = await admin.from("families").delete().eq("id", familyId)
      if (famError) return fail(500, "Couldn't delete your data. Try again.")
      familyDeleted = true
    } else {
      const { error: profError } = await admin.from("profiles").delete().eq("id", userId)
      if (profError) return fail(500, "Couldn't delete your account. Try again.")
    }
  }

  // parse_events rows cascade with the auth user.
  const { error: delError } = await admin.auth.admin.deleteUser(userId)
  if (delError) return fail(500, "Your data was deleted, but your sign-in was not. Try again to finish.")

  const emailResult = await sendEmail(deletionEmail(email, familyDeleted))
  return NextResponse.json({ deleted: true, familyDeleted, emailSent: emailResult === "sent" }, { headers: cors })
}
