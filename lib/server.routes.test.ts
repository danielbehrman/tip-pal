import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { pickSchedule } from "./server/pickSchedule"
import { parseAllowed, PARSE_LIMITS } from "./server/rateLimit"
import { bearerToken } from "./server/auth"
import { avatarPathFor, avatarPathFromStored } from "./avatar"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")

const base = { maintenanceFoods: [], weeklyFoods: [], treatmentFoods: [], recommendedFoods: [], medications: [] }

describe("D10: only known schedule fields are saved (pickSchedule)", () => {
  it("drops unknown keys at every level", () => {
    const s = pickSchedule({
      ...base,
      patientName: "Mia Hale", notes: "free text",
      maintenanceFoods: [{ name: "Peanut", dose: 1, unit: "tsp", capped: false, prepNote: null, patient: "Mia" }],
      treatmentFoods: [{ name: "Walnut", weeks: [{ week: 1, dose: 50, unit: "mg", isFinal: false, comment: "x" }], dob: "2019" }],
      medications: [{ name: "Cetirizine", dose: "5", unit: "mg", frequency: "daily", prescriber: "Dr. X" }],
    })!
    const wire = JSON.stringify(s)
    for (const bad of ["patientName", "Mia", "notes", "free text", "comment", "dob", "prescriber", "Dr. X"]) expect(wire).not.toContain(bad)
    expect(s.maintenanceFoods[0]).toEqual({ name: "Peanut", dose: 1, unit: "tsp", capped: false, prepNote: null })
    expect(s.treatmentFoods[0].weeks[0]).toEqual({ week: 1, dose: 50, unit: "mg", isFinal: false })
  })
  it("coerces types and skips nameless items", () => {
    const s = pickSchedule({ ...base, maintenanceFoods: [{ name: " Egg ", dose: "2", unit: "g" }, { dose: 1 }, "x", null] })!
    expect(s.maintenanceFoods).toEqual([{ name: "Egg", dose: 2, unit: "g", capped: false, prepNote: null }])
  })
  it("keeps visit fields only when they are clean", () => {
    const s = pickSchedule({ ...base, visitNumber: "Visit 11", nextVisitNumber: "Next visit: (Visit #12)", appointmentDate: "2027-01-14" })!
    expect(s.visitNumber).toBe("11")
    expect(s.nextVisitNumber).toBe("12")
    expect(s.appointmentDate).toBe("2027-01-14")
    const bad = pickSchedule({ ...base, appointmentDate: "next Tuesday", nextVisitNumber: 12 })!
    expect(bad.appointmentDate).toBeUndefined()
    expect(bad.nextVisitNumber).toBeUndefined()
  })
  it("runs cadence parsing on weekly foods", () => {
    const s = pickSchedule({ ...base, weeklyFoods: [{ name: "Egg", dose: 1, unit: "muffin", prepNote: null, cadenceText: "3 / Week" }] })!
    expect(s.weeklyFoods[0].cadence).toEqual({ kind: "minPerWeek", count: 3 })
  })
  it("rejects anything that is not a schedule", () => {
    expect(pickSchedule(null)).toBeNull()
    expect(pickSchedule([])).toBeNull()
    expect(pickSchedule({ maintenanceFoods: [] })).toBeNull()
  })
})

describe("D3: parse rate limit", () => {
  const now = new Date("2026-12-05T12:00:00Z")
  const ago = (min: number) => new Date(now.getTime() - min * 60000).toISOString()
  it("allows up to the hourly limit", () => {
    expect(parseAllowed(Array.from({ length: PARSE_LIMITS.perHour - 1 }, (_, i) => ago(i + 1)), now)).toBe(true)
    expect(parseAllowed(Array.from({ length: PARSE_LIMITS.perHour }, (_, i) => ago(i + 1)), now)).toBe(false)
  })
  it("applies the daily limit across hours", () => {
    expect(parseAllowed(Array.from({ length: PARSE_LIMITS.perDay }, (_, i) => ago(61 + i * 30)), now)).toBe(false)
    expect(parseAllowed(Array.from({ length: PARSE_LIMITS.perDay }, (_, i) => ago(24 * 60 + 1 + i)), now)).toBe(true)
  })
})

describe("D3: sign-in token", () => {
  it("reads only a Bearer token", () => {
    expect(bearerToken("Bearer abc.def")).toBe("abc.def")
    expect(bearerToken("abc")).toBeNull()
    expect(bearerToken(null)).toBeNull()
  })
})

describe("D4: photo paths", () => {
  const fam = "10000000-0000-0000-0000-00000000000a"
  it("builds the family folder path", () => {
    expect(avatarPathFor(fam, "image/png")).toBe(`${fam}/avatar.png`)
    expect(avatarPathFor(fam, "image/heic")).toBe(`${fam}/avatar.heic`)
  })
  it("reads the path from an old public URL or a stored path, and refuses anything else", () => {
    expect(avatarPathFromStored(`https://x.supabase.co/storage/v1/object/public/avatars/${fam}/avatar.jpg`)).toBe(`${fam}/avatar.jpg`)
    expect(avatarPathFromStored(`${fam}/avatar.jpg`)).toBe(`${fam}/avatar.jpg`)
    expect(avatarPathFromStored("../../etc/passwd")).toBeNull()
    expect(avatarPathFromStored(null)).toBeNull()
  })
})

describe("routes: sign-in, family from the token, no logging", () => {
  const parse = read("app/api/parse-schedule/route.ts")
  const upload = read("app/api/upload-photo/route.ts")
  // The deletion steps moved from the route to lib/server/deleteAccount.ts (review follow-up, 2026-12-08).
  const del = read("lib/server/deleteAccount.ts")
  it("parse needs sign-in, consent, a rate check and a size cap, and returns only pickSchedule output", () => {
    expect(parse).toMatch(/requireUser\(req\.headers\.get\("authorization"\)\)/)
    expect(parse).toMatch(/if \(!\(await aiConsentGranted\(auth\.admin, auth\.userId\)\)\)/)
    expect(read("lib/server/consentGate.ts")).toMatch(/data\?\.ai_consent_version === AI_CONSENT_VERSION/)
    expect(parse).toMatch(/parseAllowed\(/)
    expect(parse).toMatch(/text\.length > MAX_PARSE_CHARS/)
    expect(parse).toMatch(/parseScheduleText\(text, apiKey\)/)
    expect(read("lib/server/parseCore.ts")).toMatch(/const schedule = pickSchedule\(parsed\)/)
    expect(parse).toMatch(/NextResponse\.json\(\{ schedule \}/)
  })
  it("upload needs sign-in and never reads a family id from the request", () => {
    expect(upload).toMatch(/requireUser\(/)
    expect(upload).not.toMatch(/formData\.get\("familyId"\)|form\.get\("familyId"\)/)
    expect(upload).not.toMatch(/getPublicUrl/)
    expect(upload).toMatch(/avatarPathFor\(auth\.familyId/)
  })
  it("delete removes photos, push subscriptions, the family (last member) or profile, then the sign-in", () => {
    const order = ["bucket.remove", 'from("families").delete()', "auth.admin.deleteUser"].map(k => del.indexOf(k))
    expect(order.every(i => i > -1)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(del).toMatch(/from\("push_subscriptions"\)\.delete\(\)\.eq\("user_id", userId\)/)
    expect(del).toMatch(/from\("profiles"\)\.delete\(\)\.eq\("id", userId\)/)
  })
  it("no route logs request content, and preflight allows the Authorization header", () => {
    for (const src of [parse, upload, del, read("lib/server/auth.ts"), read("lib/server/parseCore.ts")]) expect(src).not.toMatch(/console\.(log|info|warn|error|debug)/)
    expect(read("lib/server/cors.ts")).toContain('"Access-Control-Allow-Headers": "Content-Type, Authorization"')
  })
  it("parse errors never echo the AI service's own message", () => {
    for (const src of [parse, read("lib/server/parseCore.ts")]) expect(src).not.toMatch(/err\.message|error\.message/)
  })
})
