// D3, D7, D10: the only way plan text leaves the device. It sends the filtered,
// previewed text with the user's sign-in token, and keeps nothing.
import type { ParsedSchedule } from "./types"

// D11: shown above the paste box.
export const PASTE_INSTRUCTIONS =
  "Paste only the food, medication and next-visit parts of your plan. Leave out names, dates of birth, record numbers, addresses and provider details."

// Task 65A: shown directly above the paste box.
export const PASTE_WHOLE_SECTION =
  "Copy the whole Plan of Care section, from the start through the next visit, and paste it here."

/** The parse route's error code when the account has no "granted" AI consent (Task 64). */
export const CONSENT_REQUIRED_CODE = "consent_required"

export interface ParseRequest {
  url: string
  init: RequestInit
}

export function buildParseRequest(text: string, accessToken: string, apiBase: string): ParseRequest {
  return {
    url: `${apiBase}/api/parse-schedule`,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ text }),
    },
  }
}

export type ParseOutcome =
  | { ok: true; schedule: ParsedSchedule }
  | { ok: false; message: string; consentRequired?: boolean }

/** Plain-language message for a failed parse. Never includes the text that was sent. */
export function parseErrorMessage(status: number, serverError?: string): string {
  if (status === 401) return "Your sign-in has expired. Sign out and sign in again, then try once more."
  if (status === 403) return "AI parsing is off for your account. You can turn it on when you parse, or enter foods by hand."
  if (status === 413) return "That plan is too long to send. Remove anything that is not a food, medication or next visit, then try again."
  if (status === 429) return "Too many parses. Try again later, or enter foods by hand."
  return serverError ? `Couldn't read the plan: ${serverError}` : "Couldn't read the plan. Try again, or enter foods by hand."
}

export async function sendParse(text: string, accessToken: string): Promise<ParseOutcome> {
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
  const { url, init } = buildParseRequest(text, accessToken, apiBase)
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    return { ok: false, message: "No connection. Check your network and try again." }
  }
  let data: { schedule?: ParsedSchedule; error?: string; code?: string } = {}
  try { data = await res.json() } catch {}
  // Task 64: no consent on the server; the app shows the consent sheet.
  if (res.status === 403 && data.code === CONSENT_REQUIRED_CODE) {
    return { ok: false, message: parseErrorMessage(403), consentRequired: true }
  }
  if (!res.ok || !data.schedule) return { ok: false, message: parseErrorMessage(res.status, data.error) }
  return { ok: true, schedule: data.schedule }
}
