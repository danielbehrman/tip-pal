import { NextRequest, NextResponse } from "next/server"
import { corsHeaders, preflight } from "@/lib/server/cors"
import { requireUser } from "@/lib/server/auth"
import { parseScheduleText } from "@/lib/server/parseCore"
import { parseAllowed } from "@/lib/server/rateLimit"
import { aiConsentGranted } from "@/lib/server/consentGate"
import { CONSENT_REQUIRED_CODE } from "@/lib/parseClient"

// D10: this route never logs or stores the text it receives. Error responses
// never echo it. Only the rebuilt schedule (pickSchedule) is returned.
const MAX_PARSE_CHARS = 20000

export async function OPTIONS(req: NextRequest) {
  return preflight(req)
}

export async function POST(req: NextRequest) {
  const cors = corsHeaders(req)
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: cors })

  // D3: sign-in required; the family comes from the token, never the request.
  const auth = await requireUser(req.headers.get("authorization"))
  if (!auth.ok) return fail(auth.status, auth.error)

  // D8, Task 64: the AI is used only with a "granted" answer to the current consent
  // text, stored for this account. Checked before the body is read, whatever the
  // client sends; the refusal carries no text and nothing is logged.
  if (!(await aiConsentGranted(auth.admin, auth.userId))) {
    return NextResponse.json({ error: "AI consent required", code: CONSENT_REQUIRED_CODE }, { status: 403, headers: cors })
  }

  let body: { text?: unknown }
  try {
    body = await req.json()
  } catch {
    return fail(400, "Invalid request body")
  }
  const text = body.text
  if (typeof text !== "string" || text.trim() === "") return fail(400, "text is required")
  if (text.length > MAX_PARSE_CHARS) return fail(413, "Plan text is too long")

  // D3: rate limit per user.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const { data: recent, error: rateError } = await auth.admin
    .from("parse_events")
    .select("created_at")
    .eq("user_id", auth.userId)
    .gte("created_at", since)
  if (rateError) return fail(500, "Could not check the parse limit")
  if (!parseAllowed((recent ?? []).map(r => r.created_at as string), new Date())) {
    return fail(429, "Too many parses. Try again later.")
  }
  const { error: recordError } = await auth.admin.from("parse_events").insert({ user_id: auth.userId })
  if (recordError) return fail(500, "Could not check the parse limit")

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) return fail(500, "AI service is not configured")

  // D10: only known fields come back, rebuilt and typed (parseCore → pickSchedule).
  const result = await parseScheduleText(text, apiKey)
  if (!result.ok) return fail(result.status, result.error)
  const schedule = result.schedule
  return NextResponse.json({ schedule }, { headers: cors })
}
