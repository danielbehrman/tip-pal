// "Send the link again" on the sign-up "Check your email" screen and the sign-in
// "Confirm your email first" screen: after a successful send the button waits
// 60 seconds, with the time left in words; a failed send starts no wait.

export const RESEND_COOLDOWN_SECONDS = 60
export const SPAM_FOLDER_TEXT = "If you don't see it, check your spam or junk folder."

export type ResendState = "idle" | "sending" | "sent" | "failed"

export interface ResendStatus {
  state: ResendState
  /** When the last successful send happened (ms), or null. Only a success sets it. */
  sentAt: number | null
}

export const RESEND_IDLE: ResendStatus = { state: "idle", sentAt: null }

/** The status after a send attempt finishes. A failure keeps the previous sentAt (no new wait). */
export function afterResend(prev: ResendStatus, failed: boolean, now: number): ResendStatus {
  return failed ? { state: "failed", sentAt: prev.sentAt } : { state: "sent", sentAt: now }
}

export function cooldownSecondsLeft(sentAt: number | null, now: number): number {
  if (sentAt === null) return 0
  return Math.max(0, Math.ceil((sentAt + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000))
}

export function countdownText(seconds: number): string {
  return `You can send it again in ${seconds} second${seconds === 1 ? "" : "s"}`
}

export interface ResendButtonView {
  disabled: boolean
  label: string
  /** The countdown line, shown only while waiting. */
  countdown: string | null
}

/** `sentLabel` is the screen's existing success message. */
export function resendButtonView(s: ResendStatus, now: number, sentLabel: string): ResendButtonView {
  const left = cooldownSecondsLeft(s.sentAt, now)
  if (s.state === "sending") return { disabled: true, label: "Sending…", countdown: null }
  if (s.state === "sent" && left > 0) return { disabled: true, label: sentLabel, countdown: countdownText(left) }
  if (s.state === "failed") return { disabled: left > 0, label: "Couldn't send. Tap to try again.", countdown: left > 0 ? countdownText(left) : null }
  return { disabled: false, label: "Send the link again", countdown: null }
}
