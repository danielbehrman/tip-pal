"use client"

// Task 65B: the buffer days ⓘ button and explanation sheet, shared by Today and the
// onboarding confirmation screen. Moved here from DailyView unchanged.
import { getBufferInfoCopy } from "../lib/bufferInfo"

/** "onPrimary": white, for the orange Today header. "onLight": for a white card. */
export function BufferInfoButton({ onClick, tone = "onPrimary" }: { onClick: () => void; tone?: "onPrimary" | "onLight" }) {
  const light = tone === "onLight"
  return (
    <button
      type="button"
      className="ml-auto flex items-center justify-center italic"
      style={{
        width: 18,
        height: 18,
        border: light ? "1.5px solid var(--color-text-secondary)" : "1.5px solid rgba(255,255,255,0.5)",
        borderRadius: "50%",
        fontSize: 10,
        color: light ? "var(--color-text-secondary)" : "#fff",
        fontFamily: "serif",
        background: "transparent",
      }}
      onClick={onClick}
      aria-label="Buffer days info"
    >
      i
    </button>
  )
}

export function BufferInfoSheet({ open, onClose, fliesToAppointments }: { open: boolean; onClose: () => void; fliesToAppointments: boolean }) {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end"
      style={{ background: "rgba(0,0,0,0.3)" }}
      onClick={onClose}
    >
      <div
        className="w-full mx-auto rounded-t-2xl px-6 pt-6 pb-10 shadow-xl"
        style={{ maxWidth: 430, background: "#fff" }}
        onClick={e => e.stopPropagation()}
      >
        <p className="text-sm leading-relaxed" style={{ color: "var(--color-text-primary)" }}>
          {getBufferInfoCopy(fliesToAppointments)}
        </p>
        <button
          className="mt-5 w-full py-3 rounded-xl text-sm font-medium"
          style={{ background: "var(--color-bg-secondary)", color: "var(--color-text-primary)" }}
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>
  )
}
