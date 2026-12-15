import { describe, it, expect } from "vitest"
import { readFileSync, existsSync, readdirSync } from "fs"
import { join, dirname, resolve } from "path"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { APP_OPEN_URL, OPEN_APP_LABEL, isAppleMobileDevice } from "./appUrl"

const root = join(__dirname, "..")
const read = (...p: string[]) => readFileSync(join(root, ...p), "utf8")

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
const IPADOS_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36"

/** Every project file a page pulls in, following relative and @/ imports. */
function importGraph(entry: string): string[] {
  const seen = new Set<string>()
  const resolveFile = (base: string) =>
    [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")].find(f => existsSync(f) && !f.endsWith("/"))
  const visit = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const src = readFileSync(file, "utf8")
    for (const m of src.matchAll(/from\s+"([^"]+)"|import\s+"([^"]+)"/g)) {
      const spec = m[1] ?? m[2]
      let base: string | null = null
      if (spec.startsWith("@/")) base = join(root, spec.slice(2))
      else if (spec.startsWith(".")) base = resolve(dirname(file), spec)
      if (!base) continue
      const f = resolveFile(base)
      if (f && /\.tsx?$/.test(f)) visit(f)
    }
  }
  visit(join(root, entry))
  return [...seen].map(f => f.slice(root.length + 1))
}

describe("Task 67: tippal URL scheme in the iOS project", () => {
  const plist = read("ios", "App", "App", "Info.plist")
  it("Info.plist registers the tippal scheme (CFBundleURLTypes)", () => {
    expect(plist).toMatch(/<key>CFBundleURLTypes<\/key>\s*<array>\s*<dict>\s*<key>CFBundleURLName<\/key>\s*<string>dev\.behrman\.tippal<\/string>\s*<key>CFBundleURLSchemes<\/key>\s*<array>\s*<string>tippal<\/string>\s*<\/array>/)
    expect(plist.match(/CFBundleURLTypes/g)).toHaveLength(1)
  })
  it("no associated domains, no entitlements, no new plugin", () => {
    expect(plist).not.toMatch(/associated-domains/)
    const appDir = join(root, "ios", "App", "App")
    expect(readdirSync(appDir).filter(f => f.endsWith(".entitlements"))).toEqual([])
    expect(read("ios", "App", "App.xcodeproj", "project.pbxproj")).not.toMatch(/CODE_SIGN_ENTITLEMENTS|associated-domains/)
    expect(Object.keys(JSON.parse(read("package.json")).dependencies)).not.toContain("@capacitor/app")
  })
})

describe("Task 67: the Open Tip Pal link", () => {
  it("is tippal://signin with no query string, hash or token", () => {
    expect(APP_OPEN_URL).toBe("tippal://signin")
    expect(APP_OPEN_URL).not.toMatch(/[?#&=]/)
    const u = new URL(APP_OPEN_URL)
    expect([u.protocol, u.search, u.hash]).toEqual(["tippal:", "", ""])
    expect(OPEN_APP_LABEL).toBe("Open Tip Pal")
  })
  it("the button links only to that address", () => {
    const btn = read("components", "OpenAppButton.tsx")
    expect(btn).toContain("href={APP_OPEN_URL}")
    expect(btn).not.toMatch(/href=\{`|href="|\+ ?APP_OPEN_URL|APP_OPEN_URL ?\+/)
  })
})

describe("Task 67: /email-confirmed", () => {
  const render = async (status: "checking" | "confirmed" | "expired", appleMobile = true) => {
    const { EmailConfirmedView } = await import("../components/EmailConfirmedMessage")
    return renderToStaticMarkup(createElement(EmailConfirmedView, { status, appleMobile }))
  }
  it("never imports Supabase, directly or through anything it imports", () => {
    const files = importGraph("app/email-confirmed/page.tsx")
    expect(files).toContain("components/EmailConfirmedMessage.tsx")
    expect(files).toContain("components/OpenAppButton.tsx")
    expect(files).toContain("components/AppReturnButtons.tsx")
    for (const f of files) {
      expect(f).not.toMatch(/supabase/i)
      expect(read(f), f).not.toMatch(/@supabase|lib\/supabase|getClient/)
    }
  })
  it("confirmed on iPhone or iPad: the Open Tip Pal button; expired and checking: none", async () => {
    const confirmed = await render("confirmed")
    expect(confirmed).toContain('href="tippal://signin"')
    expect(confirmed).toContain(">Open Tip Pal<")
    expect(await render("expired")).not.toMatch(/tippal:|Open Tip Pal/)
    expect(await render("checking")).toBe("")
  })
  it("the web Go to sign in link stays as the fallback in both states", async () => {
    expect(read("app", "email-confirmed", "page.tsx")).toContain("<EmailConfirmedMessage />")
    for (const status of ["confirmed", "expired"] as const) expect(await render(status)).toContain('href="/login"')
  })
  it("opens the app by itself only when confirmed, and only on iPhone or iPad", async () => {
    const { shouldAutoOpenApp } = await import("../components/EmailConfirmedMessage")
    expect(shouldAutoOpenApp("confirmed", IPHONE, 5)).toBe(true)
    expect(shouldAutoOpenApp("confirmed", IPAD, 5)).toBe(true)
    expect(shouldAutoOpenApp("confirmed", IPADOS_DESKTOP, 5)).toBe(true)
    expect(shouldAutoOpenApp("confirmed", IPADOS_DESKTOP, 0)).toBe(false) // a Mac
    expect(shouldAutoOpenApp("confirmed", ANDROID, 5)).toBe(false)
    expect(shouldAutoOpenApp("confirmed", WINDOWS, 0)).toBe(false)
    expect(shouldAutoOpenApp("expired", IPHONE, 5)).toBe(false)
    expect(shouldAutoOpenApp("checking", IPHONE, 5)).toBe(false)
    expect(isAppleMobileDevice(IPHONE, 0)).toBe(true)
  })
  it("tries once, after reading the link, on the client", () => {
    const src = read("components", "EmailConfirmedMessage.tsx")
    expect(src).toMatch(/if \(!triedApp\.current && shouldAutoOpenApp\(s, navigator\.userAgent, navigator\.maxTouchPoints \?\? 0\)\) \{\s*triedApp\.current = true\s*window\.location\.href = APP_OPEN_URL/)
    expect(src.indexOf("shouldAutoOpenApp(s,")).toBeGreaterThan(src.indexOf("const s = confirmLinkStatus("))
  })
  it("stays a static page for the native export (no server-only features)", () => {
    const page = read("app", "email-confirmed", "page.tsx")
    expect(page).not.toMatch(/export const (dynamic|revalidate)|from "next\/headers"|cookies\(|headers\(/)
  })
})

describe("Task 67: /reset-password success screen", () => {
  const page = read("app", "reset-password", "page.tsx")
  const block = (status: string) => {
    const start = page.indexOf(`{status === "${status}" && (`)
    return page.slice(start, page.indexOf("\n      )}\n", start))
  }
  it("Open Tip Pal (via AppReturnButtons) appears in the success state only, after the message", () => {
    expect(page).not.toContain("OpenAppButton")
    expect(page.match(/<AppReturnButtons \/>/g)).toHaveLength(1)
    const done = block("done")
    expect(done).toContain("<AppReturnButtons />")
    expect(done.indexOf("<AppReturnButtons />")).toBeGreaterThan(done.indexOf("PASSWORD_UPDATED_TEXT"))
    expect(block("expired")).not.toContain("AppReturnButtons")
    expect(block("checking")).not.toContain("AppReturnButtons")
    const form = page.slice(page.indexOf('{(status === "ready" || status === "saving") && ('), page.indexOf('{status === "done" && ('))
    expect(form).not.toContain("AppReturnButtons")
  })
  it("never opens the app by itself, and the reset itself is unchanged", () => {
    expect(page).not.toMatch(/window\.location|APP_OPEN_URL|shouldAutoOpenApp/)
    expect(page).toContain('await client.auth.signOut({ scope: "local" }).catch(() => {})')
    expect(page).toContain("await client.auth.updateUser({ password })")
  })
})

describe("Task 68: button order and style by device", () => {
  const renderButtons = async (appleMobile: boolean) => {
    const { AppReturnButtonsView } = await import("../components/AppReturnButtons")
    return renderToStaticMarkup(createElement(AppReturnButtonsView, { appleMobile }))
  }
  const anchors = (html: string) => [...html.matchAll(/<a ([^>]*)>([^<]*)<\/a>/g)].map(m => ({ attrs: m[1], text: m[2] }))
  it("iPhone and iPad: Open Tip Pal is the blue primary button, then a grey Go to sign in", async () => {
    const [open, signIn, ...rest] = anchors(await renderButtons(true))
    expect(rest).toEqual([])
    expect(open.text).toBe("Open Tip Pal")
    expect(open.attrs).toContain('href="tippal://signin"')
    expect(open.attrs).toContain("background:var(--color-primary-mid)")
    expect(signIn.text).toBe("Go to sign in")
    expect(signIn.attrs).toContain('href="/login"')
    expect(signIn.attrs).toContain("background:var(--color-primary-border)")
    expect(signIn.attrs).not.toContain("text-white")
  })
  it("every other device: no Open Tip Pal; Go to sign in is the blue primary button", async () => {
    const html = await renderButtons(false)
    expect(html).not.toMatch(/tippal:|Open Tip Pal/)
    const [signIn, ...rest] = anchors(html)
    expect(rest).toEqual([])
    expect(signIn.text).toBe("Go to sign in")
    expect(signIn.attrs).toContain("background:var(--color-primary-mid)")
    expect(signIn.attrs).toContain("text-white")
  })
  it("/email-confirmed: confirmed off iPhone/iPad hides Open Tip Pal; expired never shows it, even on iPhone", async () => {
    const { EmailConfirmedView } = await import("../components/EmailConfirmedMessage")
    const r = (status: "confirmed" | "expired", appleMobile: boolean) => renderToStaticMarkup(createElement(EmailConfirmedView, { status, appleMobile }))
    expect(r("confirmed", false)).not.toMatch(/tippal:|Open Tip Pal/)
    expect(r("confirmed", false)).toContain("background:var(--color-primary-mid)")
    expect(r("expired", true)).not.toMatch(/tippal:|Open Tip Pal/)
    expect(r("confirmed", true).indexOf("Open Tip Pal")).toBeLessThan(r("confirmed", true).indexOf("Go to sign in"))
  })
  it("the device check is the existing one, on the client; the rendered link has no query string, hash or token", async () => {
    const src = read("components", "AppReturnButtons.tsx")
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setApple\(isAppleMobileDevice\(navigator\.userAgent, navigator\.maxTouchPoints \?\? 0\)\)/)
    expect(read("components", "EmailConfirmedMessage.tsx")).toContain("setAppleMobile(isAppleMobileDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0))")
    const hrefs = [...(await renderButtons(true)).matchAll(/href="([^"]*)"/g)].map(m => m[1])
    expect(hrefs).toEqual(["tippal://signin", "/login"])
    expect(hrefs[0]).not.toMatch(/[?#&=]/)
  })
  it("the automatic attempt is unchanged", () => {
    expect(read("components", "EmailConfirmedMessage.tsx")).toMatch(/if \(!triedApp\.current && shouldAutoOpenApp\(s, navigator\.userAgent, navigator\.maxTouchPoints \?\? 0\)\) \{\s*triedApp\.current = true\s*window\.location\.href = APP_OPEN_URL/)
  })
})
