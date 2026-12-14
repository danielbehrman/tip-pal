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
  const SHARED = "If you share a family with another account, deleting your account removes only your own sign-in. The family's schedule, history, name and photo stay for the other account until the last member deletes their account."
  it("the policy says only your own sign-in is removed in a shared family", () => {
    expect(policyText()).toContain(SHARED)
    expect(policyText()).toContain("delete your account and all its data, in Settings or by email (in a shared family, only your own sign-in is removed)")
  })
  it("the Delete Account sheet says the same", () => {
    const settings = readFileSync(join(__dirname, "..", "app", "settings", "page.tsx"), "utf8")
    expect(settings).toContain("If you share this family with another account, only your own sign-in is removed. The family's schedule, history, name and photo stay for them.")
  })
})

describe("Task 59: privacy wording corrections (2026-12-14)", () => {
  const app = policyText().join("\n")
  const docs = body
  it("no backup claim; deletion is immediate from the database", () => {
    for (const t of [app, docs]) {
      expect(t).not.toMatch(/backup/i)
      expect(t).toContain("When you delete your account, your data is deleted from our database immediately.")
    }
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
