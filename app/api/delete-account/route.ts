import { NextRequest, NextResponse } from "next/server"
import { corsHeaders, preflight } from "@/lib/server/cors"
import { adminClient, bearerToken } from "@/lib/server/auth"
import { deletionEmail, sendEmail } from "@/lib/server/email"
import { deleteAccountData } from "@/lib/server/deleteAccount"

export async function OPTIONS(req: NextRequest) {
  return preflight(req)
}

// D12: Delete Account. The steps and their order are in lib/server/deleteAccount.ts.
// The confirmation email is best effort, only after the sign-in is gone: a failed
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

  const result = await deleteAccountData(admin, userId)
  if (!result.ok) return fail(500, result.error)

  const emailResult = await sendEmail(deletionEmail(email, result.familyDeleted))
  return NextResponse.json({ deleted: true, familyDeleted: result.familyDeleted, emailSent: emailResult === "sent" }, { headers: cors })
}
