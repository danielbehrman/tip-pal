"use client"

// Task 66: "Save changes?" when someone leaves a screen with unsaved edits.
// No package: in-app links (Next <Link>, including the bottom nav) are caught by
// one click listener in the capture phase on window, before Next handles them;
// back buttons that call the router go through requestLeave; on the web only,
// tab close and reload get the browser's own warning (beforeunload).
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { createLeaveController, inAppDestination, SHEET_CLOSED, type LeaveSheetState } from "../lib/unsavedChanges"
import { isNative } from "../lib/platform"

export const UNSAVED_TITLE = "Save changes?"
export const UNSAVED_SAVE = "Save"
export const UNSAVED_DISCARD = "Discard"
export const UNSAVED_KEEP = "Keep editing"

interface GuardOptions {
  /** True when anything differs from the saved values. False: never prompt. */
  dirty: boolean
  /** The screen's own save. Returns null on success, or the error text to show. */
  save: () => Promise<string | null>
}

export function useUnsavedChangesGuard({ dirty, save }: GuardOptions): { requestLeave: (go: () => void) => void; sheet: ReactNode } {
  const router = useRouter()
  const [sheetState, setSheetState] = useState<LeaveSheetState>(SHEET_CLOSED)
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const saveRef = useRef(save)
  saveRef.current = save
  const [controller] = useState(() =>
    createLeaveController({ isDirty: () => dirtyRef.current, save: () => saveRef.current(), setSheet: setSheetState })
  )
  const requestLeave = useCallback((go: () => void) => { controller.request(go) }, [controller])

  // In-app links, including the bottom nav.
  useEffect(() => {
    if (!dirty) return
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented) return
      const a = (e.target instanceof Element ? e.target.closest("a[href]") : null) as HTMLAnchorElement | null
      if (!a) return
      const dest = inAppDestination(
        { href: a.href, target: a.target, hasDownload: a.hasAttribute("download") },
        e,
        window.location
      )
      if (!dest) return
      e.preventDefault()
      e.stopPropagation()
      requestLeave(() => router.push(dest))
    }
    window.addEventListener("click", onClick, true)
    return () => window.removeEventListener("click", onClick, true)
  }, [dirty, requestLeave, router])

  // Web only: tab close and reload. The browser shows its own wording.
  useEffect(() => {
    if (!dirty || isNative()) return
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = ""
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [dirty])

  const sheet = sheetState.open ? (
    <UnsavedChangesSheet
      busy={sheetState.busy}
      error={sheetState.error}
      onSave={() => { controller.choose("save") }}
      onDiscard={() => { controller.choose("discard") }}
      onKeep={() => { controller.choose("keep") }}
    />
  ) : null

  return { requestLeave, sheet }
}

interface SheetProps {
  busy: boolean
  error: string | null
  onSave: () => void
  onDiscard: () => void
  onKeep: () => void
}

// Same look as components/ui/ConfirmSheet (portaled, z-80, white bottom sheet,
// rounded top), with three stacked buttons at 16px and at least 44px tall.
export function UnsavedChangesSheet({ busy, error, onSave, onDiscard, onKeep }: SheetProps) {
  const labelId = useId()
  const errorId = useId()
  const saveRef = useRef<HTMLButtonElement>(null)
  const discardRef = useRef<HTMLButtonElement>(null)
  const keepRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null
    keepRef.current?.focus()
    return () => returnTo?.focus()
  }, [])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault()
      if (!busy) onKeep()
    } else if (e.key === "Tab") {
      // Keep focus inside the sheet.
      e.preventDefault()
      const order = [saveRef.current, discardRef.current, keepRef.current]
      const i = order.indexOf(document.activeElement as HTMLButtonElement)
      const next = order[(i + (e.shiftKey ? order.length - 1 : 1)) % order.length]
      next?.focus()
    }
  }

  const button = "w-full min-h-[44px] py-3 rounded-xl text-base font-semibold disabled:opacity-50"
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={e => { if (e.target === e.currentTarget && !busy) onKeep() }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        onKeyDown={onKeyDown}
        className="bg-white w-full rounded-t-2xl px-6 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)" }}
      >
        <p id={labelId} className={`text-base font-semibold ${error ? "mb-2" : "mb-5"}`} style={{ color: "var(--color-text-primary)" }}>
          {UNSAVED_TITLE}
        </p>
        {error && (
          <p id={errorId} role="alert" className="text-base mb-5" style={{ color: "#dc2626" }}>
            {error}
          </p>
        )}
        <div className="flex flex-col gap-3">
          <button ref={saveRef} type="button" className={button} style={{ background: "var(--color-primary-mid)", color: "#fff" }} onClick={onSave} disabled={busy}>
            {busy ? "Saving…" : UNSAVED_SAVE}
          </button>
          <button ref={discardRef} type="button" className={button} style={{ background: "var(--color-primary-border)", color: "#dc2626" }} onClick={onDiscard} disabled={busy}>
            {UNSAVED_DISCARD}
          </button>
          <button ref={keepRef} type="button" className={button} style={{ background: "var(--color-primary-border)", color: "var(--color-text-primary)" }} onClick={onKeep} disabled={busy}>
            {UNSAVED_KEEP}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
