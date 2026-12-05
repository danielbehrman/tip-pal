import { NextRequest, NextResponse } from "next/server"
import Anthropic from "@anthropic-ai/sdk"
import { corsHeaders, preflight } from "@/lib/server/cors"
import { requireUser } from "@/lib/server/auth"
import { pickSchedule } from "@/lib/server/pickSchedule"
import { parseAllowed } from "@/lib/server/rateLimit"
import { AI_CONSENT_VERSION } from "@/lib/consent"

// D10: this route never logs or stores the text it receives. Error responses
// never echo it. Only the rebuilt schedule (pickSchedule) is returned.
const MAX_PARSE_CHARS = 20000

export async function OPTIONS(req: NextRequest) {
  return preflight(req)
}

// Removes common PII patterns from plan-of-care text before it reaches the Claude API.
// Targets labeled fields (Patient:, DOB:, Phone:, etc.), phone numbers, email addresses,
// and SSNs. Does NOT attempt generic name detection — food names would be collateral damage.
function stripPii(text: string): string {
  return text
    // Labeled PII fields — strip the label and everything after it on the same line
    .replace(
      /\b(patient(\s+name)?|dob|date\s+of\s+birth|parent(\/guardian)?|guardian|provider|physician|allergist|referring\s+physician|doctor|fax|e[-\s]?mail|address|mrn|medical\s+record\s+(number|#)?)\s*[:#]\s*.*/gi,
      ""
    )
    // "Dr. Firstname Lastname" patterns
    .replace(/\bDr\.?\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)+(\s*,?\s*(MD|DO|PhD|NP|PA)\.?)?\b/g, "")
    // Phone numbers: (123) 456-7890 / 123-456-7890 / 123.456.7890
    .replace(/\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}/g, "")
    // Email addresses
    .replace(/[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g, "")
    // SSN-like patterns (XXX-XX-XXXX)
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "")
    // Collapse excess blank lines left behind
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

const SYSTEM_PROMPT = `You are a medical dosing schedule parser. This document is a clinical plan of care that may contain protected health information such as patient names, provider names, dates of birth, phone numbers, and addresses. Your task is to extract ONLY food and medication dosing information. Do NOT reproduce, reference, or include any patient names, provider names, contact details, or identifying information in your output — treat them as noise to be ignored entirely.

Parse the provided text and return ONLY valid JSON with no explanation, no markdown, no code fences.

Return an object matching this exact schema:

{
  "visitNumber": "string — the visit number as stated in the document (e.g. '8', '9', 'Tolerance Visit 1'). If not found, omit this field.",
  "nextVisitNumber": "string — the NEXT visit, only from an explicit next-visit line (e.g. 'Next visit: (Visit #12)' → '12', 'Next visit: Tolerance Visit 1' → 'Tolerance Visit 1'). If the notes do not name the next visit, omit this field.",
  "appointmentDate": "YYYY-MM-DD — the next appointment or follow-up date. If not found, omit this field.",
  "maintenanceFoods": [
    { "name": "string", "dose": number, "unit": "string", "capped": boolean, "prepNote": "string or null" }
  ],
  "weeklyFoods": [
    { "name": "string", "dose": number, "unit": "string", "prepNote": "string or null", "cadenceText": "string" }
  ],
  "treatmentFoods": [
    {
      "name": "string",
      "weeks": [
        { "week": number, "dose": number, "unit": "string", "isFinal": boolean }
      ]
    }
  ],
  "recommendedFoods": [
    { "name": "string", "dose": number, "unit": "string", "frequencyPerWeek": "string" }
  ],
  "medications": [
    { "name": "string", "dose": "string", "unit": "string", "frequency": "string" }
  ]
}

Parsing rules:
- maintenanceFoods: foods given every morning. Set capped=true if the notes indicate a maximum or capped dose.
- weeklyFoods: maintenance foods that are NOT given every day and whose section gives a single number of times per week or specific days, for example sections headed "Weekly", "3 / Week", "2x per week", "Up to 2 / week" or "Days 1, 4". Set cadenceText to that section's header exactly as written (e.g. "Weekly", "3 / Week"). Any food from a section that is not daily, not a treatment escalation, not a frequency range and not a medication also goes here, with cadenceText set to its section header as written, or "" if there is none. Never drop such a food and never put it in maintenanceFoods.
- treatmentFoods: foods with a weekly dose escalation schedule. Each entry has a weeks array covering each week's dose.
- Set isFinal=true on a TreatmentWeek if the notes say "continue at final dose", "maintain at", "continue", or similar terminal language for that dose level. Only the last week entry should have isFinal=true.
- recommendedFoods: foods recommended at a frequency RANGE per week (e.g. "3-5x/week", "2-3 times weekly"). Set frequencyPerWeek to that range exactly as stated (e.g. "3-5"). A single number per week (e.g. "3 / Week") is a weeklyFoods section, not a recommendedFoods range.
- medications: daily medications (for example an antihistamine or an inhaled steroid), not food, not scenario kit / emergency medications. Use each medication's name exactly as written in the notes. Set frequency to how often it's given (e.g. "once daily", "twice daily").
- If the text has no recommended foods or no medications, return an empty array for that field — never omit the field.
- Seeds (sesame seed, flax seed, etc.) must have prepNote set to "Crush before serving". This is a medical requirement.
- Any food with a specific preparation instruction must have that instruction in prepNote.
- If there is no prep note, set prepNote to null.
- dose must always be a number for maintenanceFoods, weeklyFoods, treatmentFoods, and recommendedFoods (not a string). medications dose is a string (e.g. "10mg", "1 tablet").
- All fields are required. Do not omit any field.
- visitNumber: extract the visit identifier exactly as written (e.g. "Visit 8" → "8", "Tolerance Visit 1" → "Tolerance Visit 1"). Omit if not present.
- nextVisitNumber: only from a line that names the next or upcoming visit, e.g. "Next visit: (Visit #12)" → "12", "Next visit: Visit 12" → "12", "Next visit: Tolerance Visit 1" → "Tolerance Visit 1". Never derive it from the current visit number. Omit if not present.
- appointmentDate: extract the next appointment date and format it as YYYY-MM-DD. Omit if not present or unclear.`

export async function POST(req: NextRequest) {
  const cors = corsHeaders(req)
  const fail = (status: number, error: string) => NextResponse.json({ error }, { status, headers: cors })

  // D3: sign-in required; the family comes from the token, never the request.
  const auth = await requireUser(req.headers.get("authorization"))
  if (!auth.ok) return fail(auth.status, auth.error)

  let body: { text?: unknown }
  try {
    body = await req.json()
  } catch {
    return fail(400, "Invalid request body")
  }
  const text = body.text
  if (typeof text !== "string" || text.trim() === "") return fail(400, "text is required")
  if (text.length > MAX_PARSE_CHARS) return fail(413, "Plan text is too long")

  // D8: the AI is used only with a "granted" answer to the current consent text.
  const { data: consent, error: consentError } = await auth.admin
    .from("profiles")
    .select("ai_consent, ai_consent_version")
    .eq("id", auth.userId)
    .single()
  if (consentError || consent?.ai_consent !== "granted" || consent?.ai_consent_version !== AI_CONSENT_VERSION) {
    return fail(403, "AI consent required")
  }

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

  const client = new Anthropic({ apiKey })
  // Second layer: the device already filtered the text (D6); strip common patterns again.
  const sanitizedText = stripPii(text)

  let rawContent: string
  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: sanitizedText }],
    })
    const block = message.content[0]
    if (!block || block.type !== "text") return fail(502, "Unexpected response from the AI service")
    rawContent = block.text
  } catch {
    return fail(502, "The AI service did not respond. Try again.")
  }

  // Claude occasionally wraps JSON in markdown code fences despite being told not to.
  const cleaned = rawContent
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim()

  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    return fail(502, "Could not read the AI response")
  }

  // D10: only known fields, rebuilt and typed. Slice 2a: nextVisitNumber is cleaned there too.
  const schedule = pickSchedule(parsed)
  if (!schedule) return fail(502, "The AI response was not a schedule")
  return NextResponse.json({ schedule }, { headers: cors })
}
