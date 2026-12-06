import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { signUpMetadata, ADULT_LABEL, ADULT_REQUIRED_TEXT } from "./signUp"
import { AI_CONSENT_VERSION } from "./consent"

const login = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")

describe("bug 6: sign-up requires an 18 or older confirmation", () => {
  it("metadata records the confirmation with the AI consent answer", () => {
    expect(signUpMetadata({ aiConsent: true, adultConfirmed: true })).toEqual({
      ai_consent: "granted", ai_consent_version: AI_CONSENT_VERSION, adult_confirmed: true,
    })
    expect(signUpMetadata({ aiConsent: false, adultConfirmed: true }).ai_consent).toBe("declined")
  })
  it("refuses to build sign-up metadata without the confirmation", () => {
    expect(() => signUpMetadata({ aiConsent: true, adultConfirmed: false })).toThrow()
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
    expect(login).toMatch(/if \(!adultConfirmed\)/)
    expect(login).toContain("signUpMetadata({ aiConsent, adultConfirmed })")
  })
})
