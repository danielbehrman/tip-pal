import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")
function files(dir: string, ext: RegExp): string[] {
  const out: string[] = []
  for (const name of readdirSync(join(__dirname, "..", dir))) {
    const rel = `${dir}/${name}`
    if (statSync(join(__dirname, "..", rel)).isDirectory()) out.push(...files(rel, ext))
    else if (ext.test(name) && !name.includes(".test.") && !rel.includes("/fixtures/")) out.push(rel)
  }
  return out
}

describe("D5: child name and photo are optional and removable", () => {
  const settings = read("app/settings/page.tsx")
  const onboarding = read("app/onboarding/page.tsx")
  it("no screen requires a name", () => {
    for (const src of [settings, onboarding]) {
      expect(src).not.toMatch(/name is required/i)
      expect(src).not.toMatch(/setNameError/)
    }
  })
  it("onboarding decides 'already onboarded' without the name", () => {
    expect(onboarding).toMatch(/fetchOnboarded\(\)/)
    expect(onboarding).not.toMatch(/if \(name\) \{ router\.replace\("\/daily"\)/)
    expect(read("lib/supabase.ts")).toMatch(/onboarded_at: new Date\(\)\.toISOString\(\)/)
  })
  it("clearing the name in Settings keeps the family onboarded", () => {
    expect(settings).toMatch(/if \(!childName\.trim\(\)\) await markOnboarded\(\)/)
  })
  it("Settings can remove the photo, which deletes the file and clears the field", () => {
    expect(settings).toMatch(/onClick=\{handleRemovePhoto\}/)
    const lib = read("lib/supabase.ts")
    expect(lib).toMatch(/storage\.from\("avatars"\)\.remove\(paths\)/)
    expect(lib).toMatch(/update\(\{ child_photo_url: null \}\)/)
  })
  it("reminders read 'your child' when there is no name", () => {
    const r = read("app/api/send-reminders/route.ts")
    expect(r).toMatch(/const whose = childName \? `\$\{childName\}'s` : "your child's"/)
  })
  it("Today shows no name line when there is no name", () => {
    expect(read("components/DailyView.tsx")).toMatch(/\{familyName && \(/)
  })
  it("photos are shown through signed links, never public URLs", () => {
    const lib = read("lib/supabase.ts")
    expect(lib).toMatch(/createSignedUrl\(path, 60 \* 60\)/)
    expect(lib).not.toMatch(/getPublicUrl/)
  })
})

describe("D12: Delete Account in Settings", () => {
  const settings = read("app/settings/page.tsx")
  it("has a Delete account row that opens a confirmation sheet", () => {
    expect(settings).toMatch(/setConfirmingDelete\(true\)/)
    expect(settings).toMatch(/<ConfirmSheet[\s\S]*message="Delete your account\?"[\s\S]*confirmLabel="Delete account"/)
  })
  it("calls the server and goes to login afterwards", () => {
    // Task 54: a "deleted" screen first, whose Done goes to login.
    expect(settings).toContain("setDeletedResult(await deleteAccount())")
    expect(settings).toMatch(/onClick=\{\(\) => router\.replace\("\/login"\)\}/)
    expect(read("lib/supabase.ts")).toMatch(/\/api\/delete-account/)
  })
})

describe("D14: no child's name in UI text", () => {
  it("no screen, component, library or package name holds the real child's name", () => {
    const sources = [...files("app", /\.(tsx?|css)$/), ...files("components", /\.tsx?$/), ...files("lib", /\.ts$/), "package.json"]
    for (const f of sources) expect(read(f), f).not.toMatch(/joshy/i)
  })
})

describe("Today: onboarding without a name, consent re-prompt, privacy link", () => {
  const daily = read("app/daily/page.tsx")
  it("sends to onboarding by the onboarded flag, never by the name (no loop for nameless families)", () => {
    expect(daily).toMatch(/if \(!onboarded\) \{\s*\n\s*router\.replace\("\/onboarding"\)/)
    expect(daily).not.toMatch(/if \(!name\) \{/)
    expect(daily).toMatch(/fetchOnboarded\(\)\.catch\(\(\) => true\)/)
  })
  it("existing users without a current answer are asked once, and either answer is stored", () => {
    expect(daily).toMatch(/setAskConsent\(shouldPromptOnToday\(rec\)\)/)
    expect(daily).toMatch(/recordAiConsent\(choice, AI_CONSENT_VERSION\)/)
    expect(daily).toMatch(/onCancel=\{\(\) => answerConsent\("declined"\)\}/)
  })
  it("links the privacy policy", () => {
    expect(daily).toMatch(/<Link href="\/privacy"/)
  })
})

describe("D14: the iOS photo picker cannot crash on permissions", () => {
  const plist = read("ios/App/App/Info.plist")
  it.each(["NSCameraUsageDescription", "NSPhotoLibraryUsageDescription"])("%s is set with a real explanation", key => {
    const m = plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`))
    expect(m).not.toBeNull()
    expect(m![1].length).toBeGreaterThan(20)
  })
  it("a failed upload clears the picker so the same photo can be chosen again", () => {
    expect(read("app/settings/page.tsx")).toMatch(/e\.target\.value = ""/)
  })
})
