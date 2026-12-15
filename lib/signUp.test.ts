import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { signUpMetadata, ADULT_LABEL, ADULT_REQUIRED_TEXT } from "./signUp"

const login = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")

describe("bug 6: sign-up requires an 18 or older confirmation", () => {
  it("metadata records the confirmation only (Task 64: no AI consent answer at sign-up)", () => {
    expect(signUpMetadata({ adultConfirmed: true })).toEqual({ adult_confirmed: true })
  })
  it("refuses to build sign-up metadata without the confirmation", () => {
    expect(() => signUpMetadata({ adultConfirmed: false })).toThrow()
  })
  it("the login page has the unticked, required checkbox with its label", () => {
    expect(ADULT_LABEL).toBe("I am 18 or older")
    expect(login).toMatch(/adultConfirmed[^\n]*useState\(false\)/)
    expect(login).toContain("{ADULT_LABEL}")
    expect(login).toMatch(/checked=\{adultConfirmed\}/)
  })
  it("Create account is disabled until it is ticked, and the reason is in words", () => {
    expect(login).toMatch(/disabled=\{loading \|\| !adultConfirmed\}/)
    expect(login).toContain("{ADULT_REQUIRED_TEXT}")
    expect(ADULT_REQUIRED_TEXT).toMatch(/18 or older/)
  })
  it("handleSignUp sends the metadata from signUpMetadata and checks the box first", () => {
    expect(login).toContain("signUpFormError({ adultConfirmed, password, confirmPassword })") // Task 70: 18 or older is checked first inside it
    expect(login).toContain("signUpMetadata({ adultConfirmed })")
  })
})
