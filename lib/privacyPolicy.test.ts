import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"
import { PRIVACY_SECTIONS, PRIVACY_TITLE } from "./privacyPolicy"

const draft = readFileSync(join(__dirname, "..", "docs", "privacy-policy-draft.md"), "utf8")
const body = draft.slice(0, draft.indexOf("## Before publishing"))

function policyText(): string[] {
  const out: string[] = [PRIVACY_TITLE]
  for (const s of PRIVACY_SECTIONS) {
    if (s.heading) out.push(s.heading)
    for (const b of s.blocks) {
      if (b.kind === "p") out.push(b.text)
      else if (b.kind === "ul" || b.kind === "ol") out.push(...b.items)
      else { out.push(...b.head); for (const r of b.rows) out.push(...r) }
    }
  }
  return out
}

/** Every piece of text in the draft, minus its DRAFT line, effective placeholder and checklist. */
function draftPieces(): string[] {
  const pieces: string[] = []
  for (const raw of body.split("\n")) {
    const line = raw.trim()
    if (!line || line === "---" || /^\|[-| ]+\|$/.test(line)) continue
    if (line.startsWith("DRAFT.") || line.startsWith("Effective:")) continue
    if (line.startsWith("|")) {
      pieces.push(...line.split("|").map(c => c.trim()).filter(Boolean))
      continue
    }
    pieces.push(line.replace(/^#+\s*/, "").replace(/^[-*]\s+/, "").replace(/^\d+\.\s+/, ""))
  }
  return pieces
}

describe("D13: privacy page matches the draft", () => {
  const ours = policyText()
  it("every line, list item and table cell of the draft is in the app", () => {
    for (const piece of draftPieces()) expect(ours, piece).toContain(piece)
  })
  it("the app adds nothing the draft does not say", () => {
    const theirs = new Set(draftPieces())
    for (const piece of ours) expect(theirs.has(piece), piece).toBe(true)
  })
  it("omits the draft note and the checklist", () => {
    const all = ours.join("\n")
    expect(all).not.toMatch(/DRAFT|Before publishing|\[ \]/)
  })
  it("is linked from home (Today) and login", () => {
    expect(readFileSync(join(__dirname, "..", "app", "daily", "page.tsx"), "utf8")).toContain('href="/privacy"')
    expect(readFileSync(join(__dirname, "..", "app", "login", "page.tsx"), "utf8")).toContain('href="/privacy"')
  })
})

describe("bug 7: shared family on delete", () => {
  const SHARED = "If you share a family with another account, the family's schedule, history, name and photo stay for the other account until the last member deletes their account."
  it("the policy says only your own sign-in and profile are removed in a shared family (Task 61)", () => {
    expect(policyText()).toContain(SHARED)
    expect(policyText()).toContain("delete your account and all its data, in Settings or by email (in a shared family, only your own sign-in and profile are removed)")
  })
  it("the Delete Account sheet says the same", () => {
    const settings = readFileSync(join(__dirname, "..", "app", "settings", "page.tsx"), "utf8")
    expect(settings).toContain("If you share this family with another account, only your own sign-in and profile are removed. The family's schedule, history, name and photo stay for them.")
  })
})

describe("Task 59: privacy wording corrections (2026-12-14)", () => {
  const app = policyText().join("\n")
  const docs = body
  it("no backup claim", () => {
    for (const t of [app, docs]) expect(t).not.toMatch(/backup/i)
  })
  it("Anthropic: only the 30-day wording, no other retention or training claim", () => {
    for (const t of [app, docs]) {
      expect(t).toContain("Anthropic deletes API inputs and outputs within 30 days, or longer if content is flagged for safety review.")
      expect(t).not.toMatch(/2 years|usage policy|train/i)
    }
  })
  it("no Vercel log retention number", () => {
    for (const t of [app, docs]) {
      for (const line of t.split("\n").filter(l => /vercel/i.test(l))) expect(line).not.toMatch(/\d+\s*(day|hour|week|month|year)/i)
    }
  })
  it("effective December 14, 2026 in both", async () => {
    const { PRIVACY_EFFECTIVE } = await import("./privacyPolicy")
    expect(PRIVACY_EFFECTIVE).toBe("December 14, 2026")
    expect(draft).toContain("Effective: December 14, 2026")
  })
})

describe("Task 61: the deletion sentence matches lib/server/deleteAccount.ts", () => {
  const SENTENCE = "When you delete your account, your sign-in and profile are deleted from our database immediately. If you are the last member of your family, all of the family's data is deleted at the same time. If other members remain, the family's records stay for them."
  const app = policyText().join("\n")
  it("is word for word the same in the app and the draft", () => {
    expect(app).toContain(SENTENCE)
    expect(body).toContain(SENTENCE)
  })
  it("covers the last-member case and the shared-family case", () => {
    expect(SENTENCE).toMatch(/last member of your family, all of the family's data is deleted/)
    expect(SENTENCE).toMatch(/other members remain, the family's records stay for them/)
  })
  it("the code does what it says: sign-in always, the family when last, otherwise only the profile", () => {
    const code = readFileSync(join(__dirname, "server", "deleteAccount.ts"), "utf8")
    expect(code).toContain("auth.admin.deleteUser(userId)")
    expect(code).toMatch(/if \(lastMember\) \{[\s\S]*from\("families"\)\.delete\(\)[\s\S]*\} else \{[\s\S]*from\("profiles"\)\.delete\(\)\.eq\("id", userId\)/)
  })
  it("no text says deleting removes only the sign-in, or that all data goes in every case", () => {
    for (const t of [app, body]) {
      expect(t).not.toMatch(/only your own sign-in(?! and profile)/)
      expect(t).not.toContain("your data is deleted from our database immediately")
    }
  })
})

describe("Task 61: contact address", () => {
  it("one shared constant, support@behrman.dev", async () => {
    const { SUPPORT_EMAIL } = await import("./contact")
    expect(SUPPORT_EMAIL).toBe("support@behrman.dev")
    expect(readFileSync(join(__dirname, "privacyPolicy.ts"), "utf8")).toContain('import { SUPPORT_EMAIL } from "./contact"')
  })
  it("the policy (app and draft) gives support@behrman.dev, in the request paragraph and under Contact", () => {
    const app = policyText()
    expect(app).toContain("support@behrman.dev")
    expect(app.some(t => t.startsWith("Email support@behrman.dev from your account address."))).toBe(true)
    expect(draft).toMatch(/## Contact\nsupport@behrman\.dev\n/)
  })
  it("no other email address anywhere in the policy, so the old contact address is gone", () => {
    for (const t of [policyText().join("\n"), draft]) {
      const addresses = t.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []
      expect(addresses.length).toBeGreaterThan(0)
      for (const a of addresses) expect(a).toBe("support@behrman.dev")
    }
  })
})

describe("Task 62: no user-facing string says only the sign-in is removed", () => {
  // Every app source file and the policy draft; tests excluded.
  const { readdirSync, statSync } = require("fs") as typeof import("fs")
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.(tsx?|md)$/.test(name) && !/\.test\.ts$/.test(name)) files.push(p)
    }
  }
  for (const d of ["app", "components", "lib"]) walk(join(__dirname, "..", d))
  files.push(join(__dirname, "..", "docs", "privacy-policy-draft.md"), join(__dirname, "..", "README.md"))
  it("every 'only your own sign-in' is followed by 'and profile'", () => {
    const hits = files.flatMap(f => (readFileSync(f, "utf8").match(/only your own sign-in(?! and profile)/g) ?? []).map(() => f))
    expect(hits).toEqual([])
  })
  it("the Settings sheet says sign-in and profile", () => {
    expect(readFileSync(join(__dirname, "..", "app", "settings", "page.tsx"), "utf8")).toContain("only your own sign-in and profile are removed")
  })
})
