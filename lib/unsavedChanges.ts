// Task 66: unsaved-changes prompt on Settings and its sub-screens with a Save button.
// Pure parts (no React), so the rules can be tested directly.

/** A stable text form of the values a Save button saves: object keys sorted, so key order never makes a screen look edited. */
export function snapshot(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map(k => [k, (v as Record<string, unknown>)[k]]))
      : v
  )
}

/** Edited compared to the saved values? Nothing loaded yet (saved is null) is never edited. */
export function isDirty(saved: string | null, current: unknown): boolean {
  return saved !== null && snapshot(current) !== saved
}

export type LeaveChoice = "save" | "discard" | "keep"

/**
 * What a choice in the "Save changes?" sheet does.
 * save: run the screen's save; only if it succeeds (no error text) leave. A failed save stays and returns the error.
 * discard: leave without saving. keep: close the sheet and stay.
 */
export async function resolveLeave(
  choice: LeaveChoice,
  actions: { save: () => Promise<string | null>; leave: () => void }
): Promise<{ left: boolean; error: string | null }> {
  if (choice === "keep") return { left: false, error: null }
  if (choice === "discard") { actions.leave(); return { left: true, error: null } }
  let error: string | null
  try { error = await actions.save() } catch (e) { error = e instanceof Error ? e.message : "Save failed — please try again" }
  if (error) return { left: false, error }
  actions.leave()
  return { left: true, error: null }
}

/**
 * The in-app path a link click would go to, or null when the click is not an in-app
 * navigation away from this page (other site, new tab, download, modified click,
 * same page, or a hash-only link).
 */
export function inAppDestination(
  link: { href: string; target?: string; hasDownload?: boolean },
  click: { button: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean },
  here: { origin: string; pathname: string; search: string }
): string | null {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return null
  if ((link.target && link.target !== "_self") || link.hasDownload) return null
  let url: URL
  let base: URL
  try { base = new URL(here.origin + "/"); url = new URL(link.href, base) } catch { return null }
  // Scheme and host, not URL.origin: custom schemes (capacitor://localhost in the iOS app) have a "null" origin.
  if (url.protocol !== base.protocol || url.host !== base.host) return null
  const strip = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p)
  if (strip(url.pathname) === strip(here.pathname) && url.search === here.search) return null
  return url.pathname + url.search + url.hash
}

export interface LeaveSheetState { open: boolean; busy: boolean; error: string | null }
export const SHEET_CLOSED: LeaveSheetState = { open: false, busy: false, error: null }

/**
 * The prompt's behaviour, without React. request(go): leaves at once when nothing is
 * edited, otherwise opens the sheet and holds go. choose(): Save saves then leaves (a
 * failed save keeps the sheet open with the error), Discard leaves, Keep editing closes.
 */
export function createLeaveController(deps: {
  isDirty: () => boolean
  save: () => Promise<string | null>
  setSheet: (s: LeaveSheetState) => void
}) {
  let pending: (() => void) | null = null
  return {
    request(go: () => void): "left" | "prompted" {
      if (!deps.isDirty()) { go(); return "left" }
      pending = go
      deps.setSheet({ open: true, busy: false, error: null })
      return "prompted"
    },
    async choose(choice: LeaveChoice): Promise<void> {
      const go = pending
      if (!go) return
      if (choice === "keep") { pending = null; deps.setSheet(SHEET_CLOSED); return }
      if (choice === "save") deps.setSheet({ open: true, busy: true, error: null })
      const r = await resolveLeave(choice, {
        save: deps.save,
        leave: () => { pending = null; deps.setSheet(SHEET_CLOSED); go() },
      })
      if (!r.left) deps.setSheet({ open: true, busy: false, error: r.error })
    },
  }
}
