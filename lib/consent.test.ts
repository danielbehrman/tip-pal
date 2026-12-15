import { describe, it, expect } from "vitest"
import { createHash } from "crypto"
import { readFileSync } from "fs"
import { join } from "path"
import { AI_CONSENT_TEXT, AI_CONSENT_VERSION, consentAllowsParse } from "./consent"
import { classifySignInError, signInErrorText } from "./authMessages"

describe("AI consent text and version (D8)", () => {
  it("names Anthropic", () => {
    expect(AI_CONSENT_TEXT).toContain("Anthropic")
  })
  it("the text cannot change without a new version", () => {
    // If this fails you changed the consent text: bump AI_CONSENT_VERSION, then update both values here.
    const hash = createHash("sha256").update(AI_CONSENT_TEXT).digest("hex").slice(0, 16)
    expect({ version: AI_CONSENT_VERSION, hash }).toEqual({ version: "2026-12-05.1", hash: HASH })
  })
  it("parse needs granted on the current version", () => {
    expect(consentAllowsParse(null)).toBe(false)
    expect(consentAllowsParse({ choice: "declined", version: AI_CONSENT_VERSION, at: "x" })).toBe(false)
    expect(consentAllowsParse({ choice: "granted", version: "old", at: "x" })).toBe(false)
    expect(consentAllowsParse({ choice: "granted", version: AI_CONSENT_VERSION, at: "x" })).toBe(true)
  })
})

const HASH = "14a52465f453a32d"

describe("Task 34: sign-in messages", () => {
  it("an unconfirmed email gets its own message", () => {
    expect(classifySignInError({ code: "email_not_confirmed", message: "Email not confirmed" })).toBe("unconfirmed")
    expect(classifySignInError({ message: "Email not confirmed" })).toBe("unconfirmed")
    expect(signInErrorText("unconfirmed")).toMatch(/Confirm your email first/)
  })
  it("other errors keep the generic message", () => {
    expect(classifySignInError({ code: "invalid_credentials", message: "Invalid login credentials" })).toBe("credentials")
    expect(signInErrorText("credentials")).toBe("Incorrect email or password")
  })
  it("login uses the classifier, offers a resend, and sign-up without a session shows check-your-email", () => {
    const src = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")
    expect(src).toMatch(/classifySignInError\(error\)/)
    expect(src).toMatch(/auth\.resend\(\{ type: "signup", email[,} ]/)
    expect(src).toMatch(/if \(!data\.session \|\| !isEmailConfirmed\(data\.user\)\) \{[\s\S]{0,120}setMode\("check-email"\)/)
  })
  it("Task 64: sign-up no longer asks for AI consent or sends an answer", () => {
    const src = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")
    expect(src).not.toMatch(/aiConsent|AI_CONSENT|ai_consent|use AI to read/i)
    expect(src).toContain("signUpMetadata({ adultConfirmed })")
    expect(readFileSync(join(__dirname, "signUp.ts"), "utf8")).not.toMatch(/ai_consent|AI_CONSENT_VERSION/)
  })
})
