import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"
import { PASTE_INSTRUCTIONS } from "./parseClient"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")
function files(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(join(__dirname, "..", dir))) {
    const rel = `${dir}/${name}`
    if (statSync(join(__dirname, "..", rel)).isDirectory()) out.push(...files(rel))
    else if (/\.tsx?$/.test(name) && !name.includes(".test.")) out.push(rel)
  }
  return out
}

const parser = read("components/PlanParser.tsx")

describe("D6, D7: every parse goes through the filter and an exact preview", () => {
  it("setup, New Cycle and Re-parse all use PlanParser", () => {
    expect(read("app/setup/page.tsx")).toMatch(/<PlanParser/)
    expect(read("components/NewCycleFlow.tsx")).toMatch(/<PlanParser/)
    expect(read("app/re-parse/page.tsx")).toMatch(/NewCycleFlow variant="re-parse"/)
    expect(read("app/new-cycle/page.tsx")).toMatch(/NewCycleFlow variant="new-cycle"/)
  })
  it("only lib/parseClient.ts calls the parse route", () => {
    const callers = [...files("app"), ...files("components"), ...files("lib")]
      .filter(f => !f.startsWith("app/api/"))
      .filter(f => read(f).includes("/api/parse-schedule"))
    expect(callers).toEqual(["lib/parseClient.ts"])
  })
  it("the preview shows the filtered text, and Send sends exactly that text", () => {
    expect(parser).toMatch(/const r = filterPlanText\(raw, \{ knownNames \}\)/)
    expect(parser).toMatch(/setPreview\(\{ text: r\.text/)
    expect(parser).toMatch(/\{preview\.text\}/)
    expect(parser).toMatch(/sendParse\(preview\.text, token\)/)
  })
  it("the preview has Send and Cancel, and Cancel sends nothing", () => {
    expect(parser).toMatch(/onClick=\{handleSend\}\s*>\s*Send/)
    expect(parser).toMatch(/onClick=\{\(\) => setStep\("paste"\)\}\s*>\s*Cancel/)
  })
  it("no sections: an error, nothing sent, manual entry offered", () => {
    expect(parser).toMatch(/if \(!r\.ok\) \{ setPreview\(null\); setStep\("no-sections"\); return \}/)
    const block = parser.slice(parser.indexOf('step === "no-sections"'), parser.indexOf('(step === "preview"'))
    expect(block).toContain("Nothing was sent.")
    expect(block).toContain("{manualButton}")
    expect(block).not.toMatch(/sendParse|handleSend/)
  })
})

describe("D8: consent before the first parse", () => {
  it("Send checks consent and asks when it is missing or old", () => {
    expect(parser).toMatch(/allowed = consentAllowsParse\(await fetchAiConsent\(\)\)/)
    expect(parser).toMatch(/if \(!allowed\) \{ setAskingConsent\(true\); return \}/)
  })
  it("the sheet names Anthropic and records the answer with the text version", () => {
    expect(parser).toMatch(/detail=\{AI_CONSENT_TEXT\}/)
    expect(parser).toMatch(/recordAiConsent\(choice, AI_CONSENT_VERSION\)/)
  })
  it("declining sends nothing and keeps manual entry", () => {
    expect(parser).toMatch(/if \(choice === "granted"\) await send\(\)\s*\n\s*else setStep\("declined"\)/)
    const block = parser.slice(parser.indexOf('step === "declined" ? ('), parser.indexOf('step === "sending" ? ('))
    expect(block).toContain("nothing was sent")
    expect(block).toContain("{manualButton}")
  })
})

describe("D10: pasted text is never stored or logged", () => {
  it("PlanParser keeps the text only in state and clears it after a parse", () => {
    for (const bad of [/localStorage/, /sessionStorage/, /indexedDB/, /console\./, /from\("/]) expect(parser).not.toMatch(bad)
    expect(parser).toMatch(/setRaw\(""\)\s*\n\s*setPreview\(null\)\s*\n\s*onParsed/)
  })
  it("no client file writes pasted text anywhere", () => {
    for (const f of ["lib/parseClient.ts", "lib/planFilter.ts", "app/setup/page.tsx", "components/NewCycleFlow.tsx"]) {
      const src = read(f)
      expect(src, f).not.toMatch(/localStorage|sessionStorage|console\.(log|info|warn|error|debug)/)
    }
  })
})

describe("D11: paste instructions", () => {
  it("ask for food, medication and next-visit parts only, and no patient info", () => {
    expect(PASTE_INSTRUCTIONS).toMatch(/food, medication and next-visit parts/)
    expect(PASTE_INSTRUCTIONS).toMatch(/Leave out names, dates of birth, record numbers, addresses and provider details/)
    expect(parser).toMatch(/\{PASTE_INSTRUCTIONS\}/)
  })
})
