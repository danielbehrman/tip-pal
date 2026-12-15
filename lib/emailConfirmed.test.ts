import { describe, it, expect, afterEach } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { EMAIL_CONFIRMED_PATH, authRedirectUrl } from "./appUrl"
import { EMAIL_CONFIRMED_TEXT, EMAIL_LINK_EXPIRED_TEXT, confirmLinkStatus } from "./emailVerified"

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8")

describe("Task 57: /email-confirmed page", () => {
  const page = read("app", "email-confirmed", "page.tsx")
  it("shows the exact message and a sign-in link", () => {
    expect(EMAIL_CONFIRMED_TEXT).toBe("Your email is confirmed. Return to the Tip Pal app and sign in.")
    expect(page).toContain("<EmailConfirmedMessage />")
    // Task 68: the sign-in link now lives in components/AppReturnButtons.tsx, rendered by the message.
    const buttons = read("components", "AppReturnButtons.tsx")
    expect(buttons).toMatch(/href="\/login"[\s\S]{0,600}\{GO_TO_SIGN_IN\}/)
    expect(buttons.match(/minHeight: 44/g)).toHaveLength(2)
  })
  it("is static: no Supabase client, so the link never signs the browser in", () => {
    expect(page).not.toMatch(/supabase|getClient|"use client"/)
    const message = read("components", "EmailConfirmedMessage.tsx")
    expect(message).not.toMatch(/supabase|getClient|auth\./)
    expect(read("lib", "emailVerified.ts")).not.toMatch(/import/)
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

describe("Task 60: /email-confirmed expired state", () => {
  // Imported here, with relative paths, so the view renders without the @/ alias.
  const render = async (status: "checking" | "confirmed" | "expired") => {
    const { createElement } = await import("react")
    const { renderToStaticMarkup } = await import("react-dom/server")
    const { EmailConfirmedView } = await import("../components/EmailConfirmedMessage")
    return renderToStaticMarkup(createElement(EmailConfirmedView, { status }))
  }
  const html = (s: string) => s.replace(/'/g, "&#x27;")

  it("no error in the URL: confirmed, with the existing message", async () => {
    expect(confirmLinkStatus("", "")).toBe("confirmed")
    expect(confirmLinkStatus("#access_token=abc&type=signup", "")).toBe("confirmed")
    const out = await render("confirmed")
    expect(out).toContain(html(EMAIL_CONFIRMED_TEXT))
    expect(out).not.toContain("expired")
  })
  it("otp_expired in the hash: the expired text instead of the confirmed message", async () => {
    expect(confirmLinkStatus("#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", "")).toBe("expired")
    expect(EMAIL_LINK_EXPIRED_TEXT).toBe("This link has expired or was already used. If you already confirmed, sign in. If not, sign in and we will send a new link.")
    const out = await render("expired")
    expect(out).toContain(html(EMAIL_LINK_EXPIRED_TEXT))
    expect(out).not.toContain(html(EMAIL_CONFIRMED_TEXT))
  })
  it("an error in the query string also counts, and any one of the three keys is enough", () => {
    expect(confirmLinkStatus("", "?error=access_denied")).toBe("expired")
    expect(confirmLinkStatus("", "?error_code=otp_expired")).toBe("expired")
    expect(confirmLinkStatus("#error_description=whatever", "")).toBe("expired")
  })
  it("never renders the raw error text from the URL", async () => {
    for (const status of ["confirmed", "expired", "checking"] as const) {
      const out = await render(status)
      expect(out).not.toMatch(/otp_expired|access_denied|invalid or has expired/i)
    }
    const message = read("components", "EmailConfirmedMessage.tsx")
    expect(message).toMatch(/const s = confirmLinkStatus\(window\.location\.hash, window\.location\.search\)\s*setStatus\(s\)/)
    // Task 67: the only other use is opening the app (a fixed URL, nothing from this page's URL).
    expect(message.match(/window\.location/g)).toHaveLength(3)
    expect(message).toContain("window.location.href = APP_OPEN_URL")
  })
  it("shows nothing until the URL is read, so the confirmed message never flashes on an expired link", async () => {
    expect(await render("checking")).toBe("")
  })
  it("both states have the Go to sign in button (Task 68: rendered with the message)", async () => {
    for (const status of ["confirmed", "expired"] as const) {
      expect(await render(status)).toMatch(/<a[^>]*href="\/login"[^>]*>Go to sign in<\/a>/)
    }
  })
})
