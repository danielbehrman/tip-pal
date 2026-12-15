import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"
import { ADULT_REQUIRED_TEXT, signUpFormError } from "./signUp"
import { PASSWORDS_DONT_MATCH_TEXT, PASSWORD_TOO_SHORT_TEXT, newPasswordError } from "./passwordRules"

const root = join(__dirname, "..")
const login = readFileSync(join(root, "app", "login", "page.tsx"), "utf8")
const block = (mode: string) => {
  const start = login.indexOf(`{mode === "${mode}" && (`)
  return login.slice(start, login.indexOf("\n        )}\n", start))
}
const handler = (name: string) => {
  const start = login.indexOf(`async function ${name}(`)
  return login.slice(start, login.indexOf("\n  }\n", start))
}

describe("Task 70: the sign-up checks", () => {
  const ok = { adultConfirmed: true, password: "correct horse", confirmPassword: "correct horse" }
  it("matching passwords pass through", () => {
    expect(signUpFormError(ok)).toBeNull()
  })
  it("a mismatch is blocked with the shared message", () => {
    expect(PASSWORDS_DONT_MATCH_TEXT).toBe("Passwords do not match.")
    expect(signUpFormError({ ...ok, confirmPassword: "correct horsE" })).toBe(PASSWORDS_DONT_MATCH_TEXT)
    expect(signUpFormError({ ...ok, confirmPassword: "" })).toBe(PASSWORDS_DONT_MATCH_TEXT)
  })
  it("order: 18 or older, then length, then match", () => {
    expect(signUpFormError({ adultConfirmed: false, password: "short", confirmPassword: "other" })).toBe(ADULT_REQUIRED_TEXT)
    expect(signUpFormError({ adultConfirmed: true, password: "short", confirmPassword: "other" })).toBe(PASSWORD_TOO_SHORT_TEXT)
    expect(signUpFormError({ adultConfirmed: true, password: "longenough", confirmPassword: "other" })).toBe(PASSWORDS_DONT_MATCH_TEXT)
  })
  it("any failure returns before Supabase is called", () => {
    const signUp = handler("handleSignUp")
    const check = signUp.indexOf("const problem = signUpFormError({ adultConfirmed, password, confirmPassword })")
    const stop = signUp.indexOf("if (problem) { setError(problem); return }")
    expect(check).toBeGreaterThan(-1)
    expect(stop).toBeGreaterThan(check)
    expect(stop).toBeLessThan(signUp.indexOf("auth.signUp("))
    expect(stop).toBeLessThan(signUp.indexOf("setLoading(true)"))
    expect(login.match(/auth\.signUp\(/g)).toHaveLength(1)
  })
  it("one copy of the message, shared with the reset page", () => {
    expect(newPasswordError("longenough", "different")).toBe(PASSWORDS_DONT_MATCH_TEXT)
    const files: string[] = []
    const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n) && !/\.test\.ts$/.test(n)) files.push(p) } }
    for (const d of ["app", "components", "lib"]) walk(join(root, d))
    const withText = files.filter(f => /Passwords do not match|don't match/.test(readFileSync(f, "utf8"))).map(f => f.slice(root.length + 1))
    expect(withText).toEqual(["lib/passwordRules.ts"])
  })
})

describe("Task 70: the Confirm password field", () => {
  it("is on the sign-up form, right after the password hint", () => {
    const form = block("signup")
    const hint = form.indexOf('<p id="signup-password-hint"')
    const confirm = form.indexOf('placeholder="Confirm password"')
    expect(hint).toBeGreaterThan(form.indexOf('placeholder="Password"'))
    expect(confirm).toBeGreaterThan(hint)
    expect(confirm).toBeLessThan(form.indexOf('type="checkbox"'))
  })
  it("both fields: 16px text, 44px tall, new-password autocomplete, a label for screen readers", () => {
    const form = block("signup")
    for (const label of ["Password", "Confirm password"]) {
      const start = form.indexOf(`aria-label="${label}"`)
      expect(start, label).toBeGreaterThan(-1)
      const input = form.slice(form.lastIndexOf("<input", start), form.indexOf("/>", start))
      expect(input).toContain('type="password"')
      expect(input).toContain('autoComplete="new-password"')
      expect(input).toContain("text-base")
      expect(input).toContain("minHeight: 44")
    }
    expect(form).toContain("onChange={e => setConfirmPassword(e.target.value)}")
  })
  it("exists only on sign-up: sign-in and forgot password have no confirm field", () => {
    expect(login.match(/Confirm password"/g)).toHaveLength(2) // placeholder and aria-label, both on sign-up
    for (const mode of ["signin", "forgot"]) {
      expect(block(mode), mode).not.toMatch(/confirmPassword|Confirm password/)
    }
    expect(block("signin").match(/type="password"/g)).toHaveLength(1)
    expect(handler("handleSignIn")).not.toContain("confirmPassword")
  })
  it("the value goes nowhere else: not sent, not stored, not logged", () => {
    expect(login.match(/confirmPassword\b/g)).toHaveLength(3) // state, the check, the field's value
    expect(login).not.toMatch(/console\.|localStorage|sessionStorage/)
    const signUp = handler("handleSignUp")
    const call = signUp.slice(signUp.indexOf("auth.signUp("), signUp.indexOf("})", signUp.indexOf("auth.signUp(")))
    expect(call).not.toContain("confirmPassword")
  })
})
