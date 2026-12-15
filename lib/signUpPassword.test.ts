import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { MIN_PASSWORD_LENGTH, PASSWORD_HINT, PASSWORD_TOO_SHORT_TEXT, passwordLengthError } from "./passwordRules"

const login = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")
const resetPage = readFileSync(join(__dirname, "..", "app", "reset-password", "page.tsx"), "utf8")

const handler = (name: string) => {
  const start = login.indexOf(`async function ${name}(`)
  return login.slice(start, login.indexOf("\n  }\n", start))
}

describe("Task 58: password rule on sign-up", () => {
  it("one shared minimum of 8, with the hint and message built from it", () => {
    expect(MIN_PASSWORD_LENGTH).toBe(8)
    expect(PASSWORD_HINT).toBe("At least 8 characters")
    expect(PASSWORD_TOO_SHORT_TEXT).toBe("Use at least 8 characters.")
  })
  it("7 characters is blocked with the message; 8 is allowed", () => {
    expect(passwordLengthError("abcdefg")).toBe("Use at least 8 characters.")
    expect(passwordLengthError("abcdefgh")).toBeNull()
    expect(passwordLengthError("")).toBe("Use at least 8 characters.")
  })
  it("sign-up and /reset-password use the same rules module, with no number of their own", () => {
    expect(login).toContain('from "@/lib/passwordRules"')
    expect(resetPage).toContain('from "@/lib/passwordRules"')
    for (const src of [login, resetPage]) expect(src).not.toMatch(/length\s*[<>]=?\s*\d|minLength/)
  })
  it("the hint sits under the sign-up password field, linked with aria-describedby", () => {
    expect(login).toMatch(/autoComplete="new-password"[\s\S]{0,250}aria-describedby="signup-password-hint"[\s\S]{0,300}\/>\s*<p id="signup-password-hint"[^>]*>\{PASSWORD_HINT\}<\/p>/)
  })
  it("the check runs before auth.signUp and returns without calling it; the 18-or-older check stays first", () => {
    // Task 70: the checks moved into signUpFormError (lib/signUp.ts), which keeps the 18-or-older check first.
    const signUp = handler("handleSignUp")
    const check = signUp.indexOf("signUpFormError({ adultConfirmed, password, confirmPassword })")
    expect(check).toBeGreaterThan(-1)
    expect(check).toBeLessThan(signUp.indexOf("auth.signUp("))
    expect(signUp).toMatch(/if \(problem\) \{ setError\(problem\); return \}/)
    const helper = readFileSync(join(__dirname, "signUp.ts"), "utf8")
    expect(helper.indexOf("if (!opts.adultConfirmed) return ADULT_REQUIRED_TEXT")).toBeLessThan(helper.indexOf("passwordLengthError(opts.password)"))
  })
  it("sign-in has no length check, so existing shorter passwords still sign in", () => {
    const signIn = handler("handleSignIn")
    expect(signIn).toContain("signInWithPassword({ email, password })")
    expect(signIn).not.toMatch(/passwordLengthError|MIN_PASSWORD_LENGTH|\.length/)
    const signInField = login.slice(login.indexOf('autoComplete="current-password"') - 200, login.indexOf('autoComplete="current-password"') + 300)
    expect(signInField).not.toMatch(/minLength|aria-describedby/)
  })
})
