// Account-deletion confirmation email, sent through Resend's HTTP API (no package).
// Best effort: it runs only after the account is deleted, never blocks the deletion,
// and is skipped when RESEND_API_KEY or MAIL_FROM is not set.
import { SUPPORT_EMAIL } from "../contact"

export interface DeletionEmail {
  to: string
  subject: string
  text: string
}

export function deletionEmail(to: string, familyDeleted: boolean): DeletionEmail {
  const what = familyDeleted
    ? "Your Tip Pal sign-in and profile have been deleted. You were the last member of your family, so all of the family's data (schedule, dosing history, positions, groups and photo) has been deleted too."
    : "Your Tip Pal sign-in and profile have been deleted. You shared your family with another account, so the family's schedule, history, name and photo stay for them."
  return {
    to,
    subject: "Your Tip Pal account has been deleted",
    text: [
      what,
      "This cannot be undone.",
      `If you did not ask for this, email ${SUPPORT_EMAIL}.`,
      "Tip Pal",
    ].join("\n\n"),
  }
}

export type SendResult = "sent" | "skipped" | "failed"

export async function sendEmail(
  mail: DeletionEmail,
  env: { apiKey?: string; from?: string } = { apiKey: process.env.RESEND_API_KEY, from: process.env.MAIL_FROM },
  fetchImpl: typeof fetch = fetch
): Promise<SendResult> {
  if (!env.apiKey || !env.from || !mail.to) return "skipped"
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 8000)
  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.from, to: [mail.to], subject: mail.subject, text: mail.text }),
      signal: ctrl.signal,
    })
    return res.ok ? "sent" : "failed"
  } catch {
    return "failed"
  } finally {
    clearTimeout(timer)
  }
}
