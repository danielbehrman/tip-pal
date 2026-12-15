import { describe, it, expect, afterEach } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { PRODUCTION_WEB_URL, RESET_PASSWORD_PATH, authRedirectUrl } from "./appUrl"
import {
  MIN_PASSWORD_LENGTH,
  PASSWORD_TOO_SHORT_TEXT,
  PASSWORDS_DONT_MATCH_TEXT,
  PASSWORD_WEAK_TEXT,
  PASSWORD_SAME_TEXT,
  PASSWORD_UPDATE_FAILED_TEXT,
  RESET_LINK_EXPIRED_TEXT,
  PASSWORD_UPDATED_TEXT,
  newPasswordError,
  passwordLengthError,
  recoveryStatusAfterCheck,
  updatePasswordErrorText,
} from "./passwordRules"

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8")

describe("Task 56: password rules on /reset-password", () => {
  it("the shared minimum is 8", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8)
  })
  it("7 characters is blocked with the message; 8 is allowed", () => {
    expect(passwordLengthError("1234567")).toBe("Use at least 8 characters.")
    expect(passwordLengthError("12345678")).toBeNull()
    expect(newPasswordError("1234567", "1234567")).toBe(PASSWORD_TOO_SHORT_TEXT)
    expect(newPasswordError("12345678", "12345678")).toBeNull()
  })
  it("the two fields must match", () => {
    expect(newPasswordError("12345678", "12345679")).toBe(PASSWORDS_DONT_MATCH_TEXT)
    expect(newPasswordError("12345678", "")).toBe(PASSWORDS_DONT_MATCH_TEXT)
  })
})

describe("Task 56: server errors in words", () => {
  it("too short, weak, same password, expired session, anything else", () => {
    expect(updatePasswordErrorText({ code: "weak_password", message: "Password should be at least 8 characters." })).toBe(PASSWORD_TOO_SHORT_TEXT)
    expect(updatePasswordErrorText({ message: "Password should be at least 8 characters" })).toBe(PASSWORD_TOO_SHORT_TEXT)
    expect(updatePasswordErrorText({ code: "weak_password", message: "Password is known to be weak and easy to guess" })).toBe(PASSWORD_WEAK_TEXT)
    expect(updatePasswordErrorText({ code: "same_password", message: "New password should be different" })).toBe(PASSWORD_SAME_TEXT)
    expect(updatePasswordErrorText({ name: "AuthSessionMissingError", message: "Auth session missing!" })).toBe(RESET_LINK_EXPIRED_TEXT)
    expect(updatePasswordErrorText({ code: "session_not_found" })).toBe(RESET_LINK_EXPIRED_TEXT)
    expect(updatePasswordErrorText({ message: "Failed to fetch" })).toBe(PASSWORD_UPDATE_FAILED_TEXT)
    expect(updatePasswordErrorText(null)).toBe(PASSWORD_UPDATE_FAILED_TEXT)
  })
  it("the success and expired copy", () => {
    expect(PASSWORD_UPDATED_TEXT).toBe("Password updated. Return to the Tip Pal app and sign in.")
    expect(RESET_LINK_EXPIRED_TEXT).toBe("This link has expired or was already used. Request a new one.")
  })
})

describe("Task 56: recovery session detection and the expired-link state", () => {
  it("no session after the client reads the link: expired", () => {
    expect(recoveryStatusAfterCheck("checking", false)).toBe("expired")
  })
  it("a session (getSession fallback): ready", () => {
    expect(recoveryStatusAfterCheck("checking", true)).toBe("ready")
  })
  it("never overrides a status already reached (PASSWORD_RECOVERY already set ready, or saving, or done)", () => {
    expect(recoveryStatusAfterCheck("ready", false)).toBe("ready")
    expect(recoveryStatusAfterCheck("saving", false)).toBe("saving")
    expect(recoveryStatusAfterCheck("done", false)).toBe("done")
  })
  const page = read("app", "reset-password", "page.tsx")
  it("the page listens for PASSWORD_RECOVERY and falls back to getSession", () => {
    expect(page).toMatch(/onAuthStateChange\(\(event, session\) => \{[\s\S]{0,80}event === "PASSWORD_RECOVERY"/)
    expect(page).toMatch(/auth\.getSession\(\)\.then[\s\S]{0,120}recoveryStatusAfterCheck\(s, !!data\.session\)/)
    expect(page).toContain("subscription.unsubscribe()")
  })
  it("the expired state shows the message and links to the Forgot password form", () => {
    expect(page).toMatch(/status === "expired"[\s\S]{0,200}RESET_LINK_EXPIRED_TEXT[\s\S]{0,120}href="\/login\?forgot=1"/)
    expect(read("app", "login", "page.tsx")).toMatch(/get\("forgot"\) === "1"\) setMode\("forgot"\)/)
  })
  it("saves with updateUser({ password }) only after the in-app check", () => {
    expect(page.indexOf("newPasswordError(password, confirm)")).toBeLessThan(page.indexOf("auth.updateUser({ password })"))
    expect(page).toMatch(/if \(problem\) \{ setError\(problem\); return \}/)
  })
  it("on success: the message and a Go to sign in link; signs out this browser only", () => {
    // Task 68: Go to sign in comes from AppReturnButtons (blue, or grey under Open Tip Pal on iPhone and iPad).
    expect(page).toMatch(/status === "done"[\s\S]{0,200}PASSWORD_UPDATED_TEXT[\s\S]{0,300}<AppReturnButtons \/>/)
    expect(read("components", "AppReturnButtons.tsx")).toMatch(/href="\/login"[\s\S]{0,600}\{GO_TO_SIGN_IN\}/)
    expect(page).toContain('signOut({ scope: "local" })')
  })
  it("two password fields, 16px text and 44px targets", () => {
    expect(page.match(/type="password"/g)).toHaveLength(2)
    expect(page.match(/text-base rounded-xl/g)).toHaveLength(2)
    expect(page.match(/minHeight: 44/g)!.length).toBeGreaterThanOrEqual(4)
  })
})

describe("Task 56: the reset email links to the production web address", () => {
  const w = globalThis as { window?: unknown }
  afterEach(() => { delete w.window })
  it("same production URL on native and on web, never the page's origin", () => {
    w.window = { Capacitor: { isNativePlatform: () => true }, location: { origin: "capacitor://localhost" } }
    const native = authRedirectUrl(RESET_PASSWORD_PATH)
    w.window = { location: { origin: "http://localhost:3000" } }
    const web = authRedirectUrl(RESET_PASSWORD_PATH)
    expect(native).toBe("https://tippal.behrman.dev/reset-password")
    expect(web).toBe(native)
  })
  it("is the same address the native build uses for NEXT_PUBLIC_API_BASE_URL", () => {
    expect(read("scripts", "build-native.js")).toContain(`NEXT_PUBLIC_API_BASE_URL: "${PRODUCTION_WEB_URL}"`)
  })
  it("resetPasswordForEmail passes redirectTo from authRedirectUrl", () => {
    const login = read("app", "login", "page.tsx")
    expect(login).toContain("resetPasswordForEmail(email, { redirectTo: authRedirectUrl(RESET_PASSWORD_PATH) })")
    expect(login).not.toContain("window.location.origin")
    const code = read("lib", "appUrl.ts").split("\n").filter(l => !/^\s*(\/\/|\/\*\*|\*)/.test(l)).join("\n")
    expect(code).not.toContain("window")
  })
})

describe("Task 56: no bottom nav on /reset-password", () => {
  it("is in the hidden routes list", () => {
    const line = read("components", "BottomNav.tsx").split("\n").find(l => l.includes("HIDDEN_ROUTES = new Set"))!
    expect(line).toContain('"/reset-password"')
  })
})
