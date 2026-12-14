import { describe, it, expect, afterEach } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { EMAIL_CONFIRMED_PATH, authRedirectUrl } from "./appUrl"
import { EMAIL_CONFIRMED_TEXT } from "./emailVerified"

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8")

describe("Task 57: /email-confirmed page", () => {
  const page = read("app", "email-confirmed", "page.tsx")
  it("shows the exact message and a sign-in link", () => {
    expect(EMAIL_CONFIRMED_TEXT).toBe("Your email is confirmed. Return to the Tip Pal app and sign in.")
    expect(page).toContain("{EMAIL_CONFIRMED_TEXT}")
    expect(page).toMatch(/href="\/login"[\s\S]{0,200}Go to sign in/)
    expect(page).toMatch(/minHeight: 44/)
  })
  it("is static: no Supabase client, so the link never signs the browser in", () => {
    expect(page).not.toMatch(/supabase|getClient|"use client"/)
  })
  it("has no bottom nav", () => {
    const line = read("components", "BottomNav.tsx").split("\n").find(l => l.includes("HIDDEN_ROUTES = new Set"))!
    expect(line).toContain('"/email-confirmed"')
  })
})

describe("Task 57: the confirmation email links to the production web address", () => {
  const w = globalThis as { window?: unknown }
  afterEach(() => { delete w.window })
  it("same production URL on native and on web", () => {
    w.window = { Capacitor: { isNativePlatform: () => true }, location: { origin: "capacitor://localhost" } }
    const native = authRedirectUrl(EMAIL_CONFIRMED_PATH)
    w.window = { location: { origin: "http://localhost:3000" } }
    expect(native).toBe("https://tippal.behrman.dev/email-confirmed")
    expect(authRedirectUrl(EMAIL_CONFIRMED_PATH)).toBe(native)
  })
  it("signUp and the resend both pass emailRedirectTo", () => {
    const login = read("app", "login", "page.tsx")
    expect(login).toMatch(/auth\.signUp\(\{[\s\S]{0,200}emailRedirectTo: authRedirectUrl\(EMAIL_CONFIRMED_PATH\)/)
    expect(login).toContain('auth.resend({ type: "signup", email, options: { emailRedirectTo: authRedirectUrl(EMAIL_CONFIRMED_PATH) } })')
  })
})
