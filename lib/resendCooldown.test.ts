import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { RESEND_IDLE, afterResend, cooldownSecondsLeft, countdownText, resendButtonView } from "./resendCooldown"

const T0 = 1_000_000
const SENT = "Link sent. Check your email."

describe("resend cooldown: disabled for 60 seconds after a successful send", () => {
  const sent = afterResend({ ...RESEND_IDLE, state: "sending" }, false, T0)
  it("right after the send: disabled, the screen's sent message, 60 seconds left in words", () => {
    expect(resendButtonView(sent, T0, SENT)).toEqual({ disabled: true, label: SENT, countdown: "You can send it again in 60 seconds" })
  })
  it("counts down in whole seconds", () => {
    expect(resendButtonView(sent, T0 + 18_000, SENT).countdown).toBe("You can send it again in 42 seconds")
    expect(resendButtonView(sent, T0 + 59_000, SENT)).toEqual({ disabled: true, label: SENT, countdown: "You can send it again in 1 second" })
    expect(resendButtonView(sent, T0 + 59_999, SENT).disabled).toBe(true)
  })
})

describe("resend cooldown: re-enabled after 60 seconds", () => {
  const sent = afterResend(RESEND_IDLE, false, T0)
  it("at 60 seconds and later: enabled, no countdown, the normal label", () => {
    for (const t of [T0 + 60_000, T0 + 120_000]) {
      expect(resendButtonView(sent, t, SENT)).toEqual({ disabled: false, label: "Send the link again", countdown: null })
    }
  })
  it("a second successful send starts a new 60 seconds", () => {
    const again = afterResend(sent, false, T0 + 70_000)
    expect(cooldownSecondsLeft(again.sentAt, T0 + 70_000)).toBe(60)
  })
})

describe("resend cooldown: a failed send does not start it", () => {
  it("from idle: the failure message, enabled at once, no countdown", () => {
    const failed = afterResend({ ...RESEND_IDLE, state: "sending" }, true, T0)
    expect(failed.sentAt).toBeNull()
    expect(resendButtonView(failed, T0, SENT)).toEqual({ disabled: false, label: "Couldn't send. Tap to try again.", countdown: null })
  })
  it("after an earlier success whose wait is over: a failure does not restart it", () => {
    const sent = afterResend(RESEND_IDLE, false, T0)
    const failed = afterResend({ ...sent, state: "sending" }, true, T0 + 90_000)
    expect(failed.sentAt).toBe(T0)
    expect(resendButtonView(failed, T0 + 90_000, SENT).disabled).toBe(false)
  })
})

describe("resend cooldown: while sending and wording", () => {
  it("disabled while sending", () => {
    expect(resendButtonView({ state: "sending", sentAt: null }, T0, SENT)).toMatchObject({ disabled: true, label: "Sending…" })
  })
  it("countdown text", () => {
    expect(countdownText(42)).toBe("You can send it again in 42 seconds")
    expect(countdownText(1)).toBe("You can send it again in 1 second")
  })
})

describe("resend cooldown: both screens use it", () => {
  const src = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")
  it("the sign-in and check-email screens keep their sent messages", () => {
    expect(src).toContain('renderResend("Link sent. Check your email.")')
    expect(src).toContain('renderResend("Link sent again.")')
  })
  it("the button keeps the 44px tap target and is disabled from the view", () => {
    expect(src).toMatch(/disabled=\{view\.disabled\}[\s\S]{0,200}minHeight: 44/)
  })
  it("only the send result sets the cooldown", () => {
    expect(src).toMatch(/setResend\(prev => afterResend\(prev, !!error, t\)\)/)
  })
})

describe("spam folder line on both confirm-email screens", () => {
  const src = readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")
  it("has the exact copy", async () => {
    const { SPAM_FOLDER_TEXT } = await import("./resendCooldown")
    expect(SPAM_FOLDER_TEXT).toBe("If you don't see it, check your spam or junk folder.")
  })
  it("sits under the existing text and above the resend button on both screens", () => {
    expect(src).toMatch(/Open it to confirm your address, then sign in here\.\s*<\/p>\s*<p[^>]*>\{SPAM_FOLDER_TEXT\}<\/p>\s*\{renderResend\("Link sent again\."\)\}/)
    expect(src).toMatch(/\{unconfirmed && \([\s\S]{0,40}<p[^>]*>\{SPAM_FOLDER_TEXT\}<\/p>\s*\{renderResend\("Link sent\. Check your email\."\)\}/)
  })
})
