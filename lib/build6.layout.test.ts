import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { join } from "path"

const read = (p: string) => readFileSync(join(__dirname, "..", p), "utf8")

function tsxFiles(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(join(__dirname, "..", dir))) {
    const rel = `${dir}/${name}`
    const st = statSync(join(__dirname, "..", rel))
    if (st.isDirectory()) out.push(...tsxFiles(rel))
    else if (name.endsWith(".tsx")) out.push(rel)
  }
  return out
}

describe("Task 31: zoom locked on every screen", () => {
  const layout = read("app/layout.tsx")
  it("the viewport forbids zoom", () => {
    expect(layout).toMatch(/maximumScale:\s*1\b/)
    expect(layout).toMatch(/userScalable:\s*false/)
    expect(layout).toMatch(/viewportFit:\s*"cover"/)
  })

  const css = read("app/globals.css")
  it("an unlayered rule keeps every input, select and textarea at 16px or more", () => {
    // Unlayered CSS beats Tailwind utilities (which live in @layer utilities), so text-sm on an input cannot shrink it.
    const rule = css.match(/input,\s*select,\s*textarea\s*\{[^}]*\}/)
    expect(rule).not.toBeNull()
    expect(rule![0]).toMatch(/font-size:\s*max\(16px,\s*1em\)/)
    const before = css.slice(0, css.indexOf(rule![0]))
    const opens = (before.match(/@layer[^{]*\{/g) ?? []).length
    expect(opens).toBe(0)
  })

  it("the page cannot pan sideways", () => {
    expect(css).toMatch(/overflow-x:\s*clip/)
  })

  it("no input, select or textarea sets an inline font size below 16px", () => {
    for (const f of [...tsxFiles("app"), ...tsxFiles("components")]) {
      const src = read(f)
      // Take each tag through its closing "/>" (or the closing tag), so arrow
      // functions inside props (which contain ">") do not cut the tag short.
      const tags: string[] = []
      for (const m of src.matchAll(/<(input|select|textarea)\b/g)) {
        const start = m.index!
        const selfClose = src.indexOf("/>", start)
        const closeTag = src.indexOf(`</${m[1]}>`, start)
        const end = [selfClose, closeTag].filter(i => i > -1).reduce((a, b) => Math.min(a, b), src.length)
        tags.push(src.slice(start, end))
      }
      for (const t of tags) {
        const m = t.match(/fontSize:\s*(\d+)/)
        if (m) expect(Number(m[1]), `${f}: ${t.slice(0, 80)}`).toBeGreaterThanOrEqual(16)
      }
    }
  })
})

describe("Task 35: login does not scroll", () => {
  it("the 90px nav spacer lives in BottomNav, not in the layout", () => {
    expect(read("app/layout.tsx")).not.toMatch(/paddingBottom:\s*90/)
    const nav = read("components/BottomNav.tsx")
    expect(nav).toMatch(/aria-hidden[^>]*style=\{\{\s*height:\s*90/)
  })
  it("login fills exactly one dynamic viewport", () => {
    const login = read("app/login/page.tsx")
    expect(login).toMatch(/min-h-\[100dvh\]/)
    expect(login).not.toMatch(/min-h-screen/)
  })
})
