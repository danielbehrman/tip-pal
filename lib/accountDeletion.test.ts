import { describe, it, expect, vi } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { deletionEmail, sendEmail } from "./server/email"
import { isEmailConfirmed } from "./emailVerified"

const read = (...p: string[]) => readFileSync(join(__dirname, "..", ...p), "utf8")

describe("Task 54: deletion confirmation email", () => {
  it("says what was deleted, for the last member and for a shared family", () => {
    expect(deletionEmail("a@example.test", true).text).toContain("all of the family's data")
    expect(deletionEmail("a@example.test", false).text).toContain("stay for them")
    expect(deletionEmail("a@example.test", true).subject).toBe("Your Tip Pal account has been deleted")
  })
  it("is skipped without a key or sender, and nothing is called", async () => {
    const f = vi.fn()
    expect(await sendEmail(deletionEmail("a@example.test", true), { apiKey: "", from: "x@y" }, f)).toBe("skipped")
    expect(await sendEmail(deletionEmail("a@example.test", true), { apiKey: "k", from: "" }, f)).toBe("skipped")
    expect(await sendEmail(deletionEmail("", true), { apiKey: "k", from: "x@y" }, f)).toBe("skipped")
    expect(f).not.toHaveBeenCalled()
  })
  it("posts to Resend with the key, sender and recipient", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 200 }))
    expect(await sendEmail(deletionEmail("a@example.test", true), { apiKey: "k", from: "Tip Pal <no-reply@x.test>" }, f as unknown as typeof fetch)).toBe("sent")
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://api.resend.com/emails")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer k")
    expect(JSON.parse(init.body as string)).toMatchObject({ from: "Tip Pal <no-reply@x.test>", to: ["a@example.test"] })
  })
  it("a rejected or failed send reports failed, never throws", async () => {
    const bad = vi.fn(async () => new Response("{}", { status: 429 }))
    expect(await sendEmail(deletionEmail("a@example.test", true), { apiKey: "k", from: "f" }, bad as unknown as typeof fetch)).toBe("failed")
    const down = vi.fn(async () => { throw new Error("network") })
    expect(await sendEmail(deletionEmail("a@example.test", true), { apiKey: "k", from: "f" }, down as unknown as typeof fetch)).toBe("failed")
  })
})

describe("Task 54: the email never blocks deletion", () => {
  const route = read("app", "api", "delete-account", "route.ts")
  it("is sent only after the deletion, sign-in included, has succeeded", () => {
    expect(read("lib", "server", "deleteAccount.ts")).toContain("auth.admin.deleteUser(userId)")
    expect(route).toMatch(/if \(!result\.ok\) return fail\(500, result\.error\)/)
    expect(route.indexOf("sendEmail(")).toBeGreaterThan(route.indexOf("if (!result.ok)"))
  })
  it("the address is read before the user is deleted", () => {
    expect(route.indexOf("userData.user.email")).toBeLessThan(route.indexOf("deleteAccountData(admin, userId)"))
  })
  it("the response reports emailSent, and no error path depends on it", () => {
    expect(route).toContain("emailSent: emailResult === \"sent\"")
    expect(route).not.toMatch(/emailResult[^\n]*fail\(/)
  })
})

describe("Task 54: Delete account at the bottom of Settings, with a confirm", () => {
  const src = read("app", "settings", "page.tsx")
  it("Account is the last section, after Legal and Save, before the version line", () => {
    const account = src.indexOf("{/* Account: last section")
    expect(account).toBeGreaterThan(src.indexOf("{/* Legal */}"))
    expect(account).toBeGreaterThan(src.indexOf("{/* Save */}"))
    expect(account).toBeLessThan(src.indexOf("{/* Version */}"))
  })
  it("Delete account opens the confirm sheet; only its confirm deletes", () => {
    expect(src).toContain("setConfirmingDelete(true)")
    expect(src).toMatch(/confirmLabel="Delete account"[\s\S]*onConfirm=\{handleDeleteAccount\}/)
  })
  it("after deletion, says whether the email was sent", () => {
    expect(src).toContain("setDeletedResult(await deleteAccount())")
    expect(src).toContain("We couldn't send the confirmation email, but your account and data are deleted.")
  })
})

describe("Task 55: email verification required", () => {
  it("only a confirmed email counts", () => {
    expect(isEmailConfirmed({ email_confirmed_at: "2026-12-08T00:00:00Z" })).toBe(true)
    expect(isEmailConfirmed({ email_confirmed_at: null })).toBe(false)
    expect(isEmailConfirmed({})).toBe(false)
    expect(isEmailConfirmed(null)).toBe(false)
  })
  it("getSession treats an unconfirmed session as signed out", () => {
    expect(read("lib", "supabase.ts")).toMatch(/if \(session && !isEmailConfirmed\(session\.user\)\) return null/)
  })
  it("sign in and sign up without a confirmed email sign out and show the confirm step", () => {
    const login = read("app", "login", "page.tsx")
    expect(login).toMatch(/!error && !isEmailConfirmed\(signIn\.user\)/)
    expect(login).toMatch(/!data\.session \|\| !isEmailConfirmed\(data\.user\)/)
  })
  it("sign up needs an email address", () => {
    expect(read("app", "login", "page.tsx")).toMatch(/type="email"[\s\S]{0,200}required/)
  })
})

describe("Task 63: the deletion email matches the policy and the code", () => {
  const last = deletionEmail("a@example.test", true).text
  const shared = deletionEmail("a@example.test", false).text
  const src = read("lib", "server", "email.ts")
  it("no email text mentions backups", () => {
    for (const t of [last, shared]) expect(t).not.toMatch(/backup/i)
    expect(src).not.toMatch(/backup/i)
  })
  it("points to SUPPORT_EMAIL, never 'reply to this email'", async () => {
    const { SUPPORT_EMAIL } = await import("./contact")
    for (const t of [last, shared]) {
      expect(t).toContain(`If you did not ask for this, email ${SUPPORT_EMAIL}.`)
      expect(t).not.toMatch(/reply to this email/i)
    }
    expect(src).toContain('import { SUPPORT_EMAIL } from "../contact"')
    expect(src).not.toContain("support@behrman.dev")
  })
  it("both branches say sign-in and profile, like the policy and deleteAccount.ts", () => {
    for (const t of [last, shared]) {
      expect(t).toContain("Your Tip Pal sign-in and profile have been deleted.")
      expect(t).not.toMatch(/sign-in (has|have) been deleted/)
    }
    expect(last).toContain("You were the last member of your family, so all of the family's data")
    expect(last).toContain("has been deleted too.")
    expect(shared).toContain("so the family's schedule, history, name and photo stay for them.")
    const policy = read("lib", "privacyPolicy.ts")
    expect(policy).toContain("your sign-in and profile are deleted from our database immediately")
    expect(policy).toContain("If you are the last member of your family, all of the family's data is deleted at the same time.")
    expect(policy).toContain("If other members remain, the family's records stay for them.")
  })
  it("the sender is unchanged: MAIL_FROM, no address written in the code", async () => {
    expect(src).toContain("from: process.env.MAIL_FROM")
    expect(src).not.toMatch(/no-reply@/)
    const f = vi.fn(async () => new Response("{}", { status: 200 }))
    await sendEmail(deletionEmail("a@example.test", false), { apiKey: "k", from: "Tip Pal <no-reply@mail.example.test>" }, f as unknown as typeof fetch)
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).from).toBe("Tip Pal <no-reply@mail.example.test>")
  })
})
