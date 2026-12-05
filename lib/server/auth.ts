// D3: every API route that touches family data or the AI needs a signed-in user.
// The token is checked with Supabase; the family is read server-side, never taken
// from the request.
import { createClient, SupabaseClient } from "@supabase/supabase-js"

export function adminClient(): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

export function bearerToken(header: string | null): string | null {
  const m = (header ?? "").match(/^Bearer\s+(\S+)$/i)
  return m ? m[1] : null
}

export type AuthResult =
  | { ok: true; userId: string; familyId: string; admin: SupabaseClient }
  | { ok: false; status: 401 | 500; error: string }

export async function requireUser(authorization: string | null): Promise<AuthResult> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return { ok: false, status: 500, error: "Server is not configured" }
  }
  const token = bearerToken(authorization)
  if (!token) return { ok: false, status: 401, error: "Sign in required" }
  const admin = adminClient()
  const { data, error } = await admin.auth.getUser(token)
  if (error || !data.user) return { ok: false, status: 401, error: "Sign in required" }
  const { data: profile, error: pErr } = await admin.from("profiles").select("family_id").eq("id", data.user.id).single()
  if (pErr || !profile?.family_id) return { ok: false, status: 401, error: "Sign in required" }
  return { ok: true, userId: data.user.id, familyId: profile.family_id as string, admin }
}
