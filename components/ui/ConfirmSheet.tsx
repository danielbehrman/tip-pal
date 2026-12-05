"use client"

import { useEffect, useId, useRef } from "react"
import { createPortal } from "react-dom"

interface ConfirmSheetProps {
  message: string
  /** Optional longer text under the message (consent, delete account). */
  detail?: string
  confirmLabel: string
  cancelLabel?: string
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
}

// Bottom-sheet confirmation, same look as the History delete sheet
// (app/history/page.tsx). Portaled to body at z-80 so it sits above
// DayEditor's full-screen layer (z-70).
export default function ConfirmSheet({ message, detail, confirmLabel, cancelLabel = "Cancel", busy = false, onConfirm, onCancel }: ConfirmSheetProps) {
  const labelId = useId()
  const detailId = useId()
  const cancelRef = useRef<HTMLButtonElement>(null)
  const confirmRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null
    cancelRef.current?.focus()
    return () => returnTo?.focus()
  }, [])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault()
      onCancel()
    } else if (e.key === "Tab") {
      // Two buttons only: keep focus inside the sheet.
      e.preventDefault()
      const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current
      next?.focus()
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end"
      style={{ background: "rgba(0,0,0,0.4)" }}
      onClick={e => { if (e.target === e.currentTarget) onCancel() }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={labelId}
        aria-describedby={detail ? detailId : undefined}
        onKeyDown={onKeyDown}
        className="bg-white w-full rounded-t-2xl px-6 pt-6"
        style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 24px)" }}
      >
        <p id={labelId} className={`text-base font-semibold ${detail ? "mb-2" : "mb-5"}`} style={{ color: "var(--color-text-primary)" }}>
          {message}
        </p>
        {detail && (
          <p id={detailId} className="text-sm mb-5" style={{ color: "var(--color-text-secondary)", maxHeight: "50dvh", overflowY: "auto" }}>
            {detail}
          </p>
        )}
        <div className="flex gap-3">
          <button
            ref={confirmRef}
            type="button"
            className="flex-1 min-h-[44px] py-3 rounded-xl text-sm font-semibold disabled:opacity-50"
            style={{ background: "var(--color-primary-mid)", color: "#fff" }}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="flex-1 min-h-[44px] py-3 rounded-xl text-sm font-semibold"
            style={{ background: "var(--color-primary-border)", color: "var(--color-text-primary)" }}
            onClick={onCancel}
            disabled={busy}
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
