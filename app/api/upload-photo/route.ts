import { NextRequest, NextResponse } from "next/server"
import { corsHeaders, preflight } from "@/lib/server/cors"
import { requireUser } from "@/lib/server/auth"
import { avatarPathFor, AVATAR_TYPES, MAX_AVATAR_BYTES } from "@/lib/avatar"

export async function OPTIONS(req: NextRequest) {
  return preflight(req)
}

// D3, D4: sign-in required; the photo always goes to the signed-in user's own
// family folder in the private avatars bucket. The client never names the family.
export async function POST(req: NextRequest) {
  const cors = corsHeaders(req)
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: cors })

  const auth = await requireUser(req.headers.get("authorization"))
  if (!auth.ok) return fail(auth.status, auth.error)

  let file: File | null = null
  try {
    const form = await req.formData()
    const f = form.get("file")
    file = f instanceof File ? f : null
  } catch {
    return fail(400, "Invalid upload")
  }
  if (!file) return fail(400, "Missing file")
  if (!AVATAR_TYPES.includes(file.type)) return fail(415, "Use a JPEG, PNG, HEIC or WebP photo")
  if (file.size > MAX_AVATAR_BYTES) return fail(413, "That photo is too large. Pick one under 8 MB.")

  const path = avatarPathFor(auth.familyId, file.type)
  const bucket = auth.admin.storage.from("avatars")

  // Remove any earlier photo with a different extension, so only one remains.
  const { data: existing } = await bucket.list(auth.familyId)
  const stale = (existing ?? []).map(o => `${auth.familyId}/${o.name}`).filter(p => p !== path)
  if (stale.length) await bucket.remove(stale)

  const { error } = await bucket.upload(path, await file.arrayBuffer(), { upsert: true, contentType: file.type })
  if (error) return fail(500, "Upload failed. Try again.")

  const { error: saveError } = await auth.admin.from("families").update({ child_photo_url: path }).eq("id", auth.familyId)
  if (saveError) return fail(500, "Upload failed. Try again.")

  return NextResponse.json({ path }, { status: 200, headers: cors })
}
