import { describe, it, expect } from "vitest"
import { readFileSync } from "fs"
import { join } from "path"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")

describe("Task 33: sign-out reachable from every screen", () => {
  const nav = read("components/BottomNav.tsx")
  const hiddenLine = nav.split("\n").find(l => l.includes("HIDDEN_ROUTES = new Set"))!
  const hidden = [...hiddenLine.matchAll(/"(\/[a-z-]*)"/g)].map(m => m[1])
  const signedOutScreens = new Set(["/login", "/privacy", "/disclaimer", "/", "/reset-password", "/email-confirmed"])

  it("every signed-in screen without the bottom nav shows the header Sign out", () => {
    const needing = hidden.filter(r => !signedOutScreens.has(r))
    expect(needing.sort()).toEqual(["/onboarding", "/setup"])
    for (const r of needing) {
      expect(read(`app${r}/page.tsx`), r).toMatch(/<SignOutButton \/>/)
    }
  })
  it("screens with the bottom nav reach Settings, which has Sign out", () => {
    expect(nav).toContain('href: "/settings"')
    expect(read("app/settings/page.tsx")).toMatch(/onClick=\{handleSignOut\}/)
  })
  it("the button is at least 44px tall", () => {
    expect(read("components/SignOutButton.tsx")).toMatch(/minHeight: 44/)
  })
})
