import { describe, it, expect, vi, afterEach } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"
import type { SupabaseClient } from "@supabase/supabase-js"
import {
  AI_CONSENT_ACCEPT_LABEL,
  AI_CONSENT_LEAD,
  AI_CONSENT_MANUAL_LABEL,
  AI_CONSENT_PROMPT,
  AI_CONSENT_TEXT,
  AI_CONSENT_VERSION,
  consentAllowsParse,
} from "./consent"
import { aiConsentGranted } from "./server/consentGate"
import { CONSENT_REQUIRED_CODE, sendParse } from "./parseClient"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")
const parser = read("components", "PlanParser.tsx")
const login = read("app", "login", "page.tsx")
const route = read("app", "api", "parse-schedule", "route.ts")

/** The body of a function in PlanParser, up to its closing brace at two-space indent. */
function fn(name: string): string {
  const start = parser.indexOf(`function ${name}(`)
  return parser.slice(start, parser.indexOf("\n  }\n", start))
}

const EXACT =
  "Optional: use AI to read my plan. To build your schedule, Tip Pal sends the food, medication and next-visit parts of the plan you paste to Anthropic, our AI provider. Identifiers it finds are removed first, and you see exactly what will be sent before anything leaves your phone. We save only the resulting schedule, never the text you paste. You can say no and enter foods by hand. You can change your answer the next time you parse."

describe("Task 64: sign-up no longer asks for AI consent", () => {
  it("no consent text or control on the sign-up page", () => {
    expect(login).not.toMatch(/AI_CONSENT|aiConsent|use AI to read|Anthropic/i)
  })
  it("keeps the 18-or-older check, the password hint and rule, and the privacy policy link", () => {
    expect(login).toContain("{ADULT_LABEL}")
    expect(login).toContain("signUpFormError({ adultConfirmed, password, confirmPassword })") // Task 70
    expect(login).toContain("{PASSWORD_HINT}")
    expect(readFileSync(join(root, "lib", "signUp.ts"), "utf8")).toContain("passwordLengthError(opts.password)")
    expect(login).toMatch(/href="\/privacy"/)
  })
})

describe("Task 64: the consent text is word for word the agreed text, in one place", () => {
  it("lead plus body is exactly the agreed text", () => {
    expect(AI_CONSENT_PROMPT).toBe(EXACT)
    expect(`${AI_CONSENT_LEAD} ${AI_CONSENT_TEXT}`).toBe(EXACT)
  })
  it("the sheet shows the lead as its heading and the body under it, with the two button labels", () => {
    expect(parser).toMatch(/<ConfirmSheet\s+message=\{AI_CONSENT_LEAD\}\s+detail=\{AI_CONSENT_TEXT\}\s+confirmLabel=\{AI_CONSENT_ACCEPT_LABEL\}\s+cancelLabel=\{AI_CONSENT_MANUAL_LABEL\}/)
    expect(AI_CONSENT_ACCEPT_LABEL).toBe("Use AI to read my plan")
    expect(AI_CONSENT_MANUAL_LABEL).toBe("Enter foods by hand")
  })
  it("the text is written once (lib/consent.ts) and the sheet appears in one component", () => {
    const files: string[] = []
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) walk(p)
        else if (/\.tsx?$/.test(name) && !/\.test\.ts$/.test(name)) files.push(p)
      }
    }
    for (const d of ["app", "components", "lib"]) walk(join(root, d))
    const withText = files.filter(f => /use AI to read my plan\.|sends the food, medication and next-visit parts/.test(readFileSync(f, "utf8")))
    expect(withText.map(f => f.slice(root.length + 1))).toEqual(["lib/consent.ts"])
    const withSheet = files.filter(f => readFileSync(f, "utf8").includes("message={AI_CONSENT_LEAD}"))
    expect(withSheet.map(f => f.slice(root.length + 1))).toEqual(["components/PlanParser.tsx"])
  })
})

describe("Task 64: nothing is read or sent before consent", () => {
  it("the parser starts in a consent check, and the paste box shows only after it", () => {
    expect(parser).toContain('useState<Step>("consent-check")')
    expect(parser).toMatch(/consentAllowsParse\(rec\) \? setStep\("paste"\) : setAskingConsent\(true\)/)
    expect(parser).toMatch(/\(\) => \{ if \(!cancelled\) setAskingConsent\(true\) \}/) // a failed read asks too
    expect(parser).toMatch(/\{step === "paste" && \(/)
  })
  it("the only network call is sendParse inside send(), and send() runs only after a recorded or checked yes", () => {
    expect(parser.match(/sendParse\(/g)).toHaveLength(1)
    expect(fn("send")).toContain("sendParse(preview.text, token)")
    const calls = parser.match(/await send\(\)/g) ?? []
    expect(calls).toHaveLength(2)
    const handleSend = fn("handleSend")
    expect(handleSend.indexOf("if (!allowed) { setAskingConsent(true); return }")).toBeLessThan(handleSend.indexOf("await send()"))
    const accept = fn("acceptConsent")
    expect(accept.indexOf('await recordAiConsent("granted", AI_CONSENT_VERSION)')).toBeLessThan(accept.indexOf("await send()"))
    expect(accept).toMatch(/catch \{[\s\S]*?return\s*\n\s*\}/) // a failed save stops before sending
  })
  it("a consent_required refusal from the server reopens the sheet instead of an error", () => {
    expect(fn("send")).toMatch(/if \(!result\.ok && result\.consentRequired\) \{ setStep\("preview"\); setAskingConsent\(true\); return \}/)
  })
})

describe("Task 64: accepting records consent, declining does not", () => {
  it("accept records granted with the current version (same columns and value sign-up used)", () => {
    expect(fn("acceptConsent")).toContain('recordAiConsent("granted", AI_CONSENT_VERSION)')
    expect(read("lib", "supabase.ts")).toMatch(/rpc\("record_ai_consent", \{ p_choice: choice, p_version: version \}\)/)
  })
  it("Enter foods by hand records nothing, sends nothing, clears the text and goes to manual entry", () => {
    const decline = fn("declineConsent")
    expect(decline).not.toMatch(/recordAiConsent|send\(|sendParse/)
    expect(decline).toContain("onManual()")
    expect(decline).toContain('setRaw("")')
    expect(parser).toContain("onCancel={declineConsent}")
  })
  it("someone who declined earlier, or never answered, is asked again; a current yes is not", () => {
    expect(consentAllowsParse(null)).toBe(false)
    expect(consentAllowsParse({ choice: null, version: null, at: null })).toBe(false)
    expect(consentAllowsParse({ choice: "declined", version: AI_CONSENT_VERSION, at: "x" })).toBe(false)
    expect(consentAllowsParse({ choice: "granted", version: AI_CONSENT_VERSION, at: "2026-12-05T00:00:00Z" })).toBe(true)
  })
})

describe("Task 64: the server refuses a parse without consent, whatever the client does", () => {
  function fakeAdmin(row: Record<string, unknown> | null, error: unknown = null) {
    const query = { select: () => query, eq: () => query, single: () => Promise.resolve({ data: row, error }) }
    return { from: vi.fn(() => query) } as unknown as SupabaseClient
  }
  it("only a stored granted answer on the current version passes", async () => {
    expect(await aiConsentGranted(fakeAdmin(null), "u")).toBe(false)
    expect(await aiConsentGranted(fakeAdmin({ ai_consent: null, ai_consent_version: null }), "u")).toBe(false)
    expect(await aiConsentGranted(fakeAdmin({ ai_consent: "declined", ai_consent_version: AI_CONSENT_VERSION }), "u")).toBe(false)
    expect(await aiConsentGranted(fakeAdmin({ ai_consent: "granted", ai_consent_version: "old" }), "u")).toBe(false)
    expect(await aiConsentGranted(fakeAdmin({ ai_consent: "granted", ai_consent_version: AI_CONSENT_VERSION }, { message: "x" }), "u")).toBe(false)
    expect(await aiConsentGranted(fakeAdmin({ ai_consent: "granted", ai_consent_version: AI_CONSENT_VERSION }), "u")).toBe(true)
  })
  it("the route checks it right after sign-in, before reading the body, the rate limit or Anthropic", () => {
    const gate = route.indexOf("await aiConsentGranted(auth.admin, auth.userId)")
    expect(gate).toBeGreaterThan(route.indexOf("requireUser("))
    expect(gate).toBeLessThan(route.indexOf("req.json()"))
    expect(gate).toBeLessThan(route.indexOf("parse_events"))
    expect(gate).toBeLessThan(route.indexOf("parseScheduleText("))
  })
  it("the refusal is a 403 with the consent code, no pasted text, nothing logged", () => {
    expect(route).toContain('NextResponse.json({ error: "AI consent required", code: CONSENT_REQUIRED_CODE }, { status: 403, headers: cors })')
    expect(route).not.toMatch(/console\./)
  })
})

describe("Task 64: the app recognises the server's consent refusal", () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it("a 403 with consent_required comes back as consentRequired", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "AI consent required", code: CONSENT_REQUIRED_CODE }), { status: 403 })))
    const r = await sendParse("Maintenance foods\nPeanut 1 tsp", "token")
    expect(r).toMatchObject({ ok: false, consentRequired: true })
  })
  it("other errors do not", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Too many parses." }), { status: 429 })))
    const r = await sendParse("x", "token")
    expect(r.ok).toBe(false)
    expect(r).not.toHaveProperty("consentRequired")
  })
})
