"use client"

import { useEffect, useState } from "react"
import ConfirmSheet from "@/components/ui/ConfirmSheet"
import { filterPlanText } from "@/lib/planFilter"
import { sendParse, PASTE_INSTRUCTIONS, PASTE_WHOLE_SECTION } from "@/lib/parseClient"
import { getAccessToken, fetchAiConsent, recordAiConsent } from "@/lib/supabase"
import { AI_CONSENT_ACCEPT_LABEL, AI_CONSENT_LEAD, AI_CONSENT_MANUAL_LABEL, AI_CONSENT_TEXT, AI_CONSENT_VERSION, consentAllowsParse } from "@/lib/consent"
import type { ParsedSchedule } from "@/lib/types"

// D6, D7, D8, D10, D11: the one paste-and-parse step, used by setup, New Cycle and
// Re-parse. The pasted text lives only in this component's state: it is never
// saved, logged or sent anywhere except as the previewed, filtered text.
// Task 64: AI consent is asked here, when the paste screen opens, by anyone without
// a recorded yes. Nothing is pasted, read or sent before the answer. Yes is
// recorded (record_ai_consent, same columns and value sign-up used); "Enter foods by
// hand" records nothing and goes to manual entry, so the next parse asks again.
// Send checks again, and a consent_required refusal from the server reopens the sheet.

type Step = "consent-check" | "paste" | "preview" | "no-sections" | "sending" | "error"

interface PlanParserProps {
  heading: string
  /** The stored child name, if any, so it is removed from the outgoing text. */
  knownNames: string[]
  onParsed: (schedule: ParsedSchedule) => void
  onManual: () => void
  manualLabel?: string
}

export default function PlanParser({ heading, knownNames, onParsed, onManual, manualLabel = "Enter foods by hand instead" }: PlanParserProps) {
  const [step, setStep] = useState<Step>("consent-check")
  const [raw, setRaw] = useState("")
  const [preview, setPreview] = useState<{ text: string; dropped: number } | null>(null)
  const [error, setError] = useState("")
  const [askingConsent, setAskingConsent] = useState(false)
  const [savingConsent, setSavingConsent] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetchAiConsent().then(
      rec => { if (!cancelled) consentAllowsParse(rec) ? setStep("paste") : setAskingConsent(true) },
      () => { if (!cancelled) setAskingConsent(true) },
    )
    return () => { cancelled = true }
  }, [])

  function handleCheck() {
    const r = filterPlanText(raw, { knownNames })
    if (!r.ok) { setPreview(null); setStep("no-sections"); return }
    setPreview({ text: r.text, dropped: r.droppedLines })
    setStep("preview")
  }

  async function handleSend() {
    if (!preview) return
    let allowed = false
    try {
      allowed = consentAllowsParse(await fetchAiConsent())
    } catch {
      allowed = false
    }
    if (!allowed) { setAskingConsent(true); return }
    await send()
  }

  async function send() {
    if (!preview) return
    setStep("sending")
    let token: string
    try {
      token = await getAccessToken()
    } catch {
      setError("Your sign-in has expired. Sign out and sign in again, then try once more.")
      setStep("error")
      return
    }
    const result = await sendParse(preview.text, token)
    if (!result.ok && result.consentRequired) { setStep("preview"); setAskingConsent(true); return }
    if (!result.ok) { setError(result.message); setStep("error"); return }
    // D10: drop the pasted text as soon as it has done its job.
    setRaw("")
    setPreview(null)
    onParsed(result.schedule)
  }

  async function acceptConsent() {
    setSavingConsent(true)
    try {
      await recordAiConsent("granted", AI_CONSENT_VERSION)
    } catch {
      setSavingConsent(false)
      setAskingConsent(false)
      setError("Couldn't save your answer. Check your connection and try again.")
      setStep("error")
      return
    }
    setSavingConsent(false)
    setAskingConsent(false)
    // Asked at Send (or refused by the server): send the previewed text now.
    // Asked when the screen opened: go on to the paste screen.
    if (preview && step !== "consent-check") await send()
    else setStep("paste")
  }

  /** "Enter foods by hand": records nothing, sends nothing. */
  function declineConsent() {
    setAskingConsent(false)
    setRaw("")
    setPreview(null)
    onManual()
  }

  const manualButton = (
    <button
      type="button"
      className="text-sm text-center"
      style={{ color: "var(--color-text-secondary)", minHeight: 44, textDecoration: "underline" }}
      onClick={onManual}
    >
      {manualLabel}
    </button>
  )

  return (
    <div className="px-4 pt-6 pb-24 flex flex-col gap-4">
      {step === "paste" && (
        <>
          <div>
            <p className="text-sm font-medium mb-1" style={{ color: "var(--color-text-primary)" }}>{heading}</p>
            <p className="text-sm mb-3" style={{ color: "var(--color-text-secondary)" }}>
              {PASTE_INSTRUCTIONS}
            </p>
            <p className="text-sm mb-3" style={{ color: "var(--color-text-secondary)" }}>
              {PASTE_WHOLE_SECTION}
            </p>
            <textarea
              aria-label={heading}
              className="w-full p-4 rounded-xl text-base resize-none outline-none"
              style={{ minHeight: 200, border: "0.5px solid var(--color-primary-border)", color: "var(--color-text-primary)", background: "#fff" }}
              placeholder={"Maintenance foods\nPeanut butter 1 tsp\n\nMedications\nCetirizine 5 mg once daily\n\nNext visit: Visit 12, Jan 14"}
              value={raw}
              onChange={e => setRaw(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
            />
          </div>
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white disabled:opacity-40"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={handleCheck}
            disabled={raw.trim() === ""}
          >
            Check what will be sent
          </button>
          <p className="text-xs text-center" style={{ color: "var(--color-text-muted)" }}>
            Nothing leaves your phone until you see it and tap Send.
          </p>
          {manualButton}
        </>
      )}

      {step === "no-sections" && (
        <>
          <p className="text-base font-semibold" role="alert" style={{ color: "var(--color-text-primary)" }}>
            No food, medication or next-visit sections found
          </p>
          <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
            Nothing was sent. Tip Pal looks for headings such as Maintenance, Daily, Weekly, 3 / Week, Treatment, Recommended, Medications and Next visit. Paste those parts with their headings, or enter your foods by hand.
          </p>
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={() => setStep("paste")}
          >
            Edit pasted text
          </button>
          {manualButton}
        </>
      )}

      {(step === "preview" || step === "sending") && preview && (
        <>
          <p className="text-base font-semibold" style={{ color: "var(--color-text-primary)" }}>
            This is exactly what will be sent
          </p>
          <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>
            Tip Pal sends this text to Anthropic, its AI provider, to build your schedule. {preview.dropped} {preview.dropped === 1 ? "line was" : "lines were"} left out. Check that no names, dates of birth or contact details remain.
          </p>
          <pre
            aria-label="Text that will be sent"
            tabIndex={0}
            className="w-full p-4 rounded-xl text-sm whitespace-pre-wrap break-words"
            style={{ maxHeight: "45dvh", overflowY: "auto", border: "0.5px solid var(--color-primary-border)", background: "#fff", color: "var(--color-text-primary)", fontFamily: "inherit" }}
          >
            {preview.text}
          </pre>
          {step === "sending" ? (
            <p className="text-center text-sm py-3" role="status" style={{ color: "var(--color-text-secondary)" }}>
              Reading your plan…
            </p>
          ) : (
            <div className="flex gap-3">
              <button
                className="flex-1 min-h-[44px] py-3 rounded-xl text-base font-semibold text-white"
                style={{ background: "var(--color-primary-mid)" }}
                onClick={handleSend}
              >
                Send
              </button>
              <button
                className="flex-1 min-h-[44px] py-3 rounded-xl text-base font-semibold"
                style={{ background: "var(--color-primary-border)", color: "var(--color-text-primary)" }}
                onClick={() => setStep("paste")}
              >
                Cancel
              </button>
            </div>
          )}
        </>
      )}

      {step === "error" && (
        <>
          <p className="text-sm font-medium" role="alert" style={{ color: "#dc2626" }}>{error}</p>
          <button
            className="w-full py-4 rounded-xl text-base font-semibold text-white"
            style={{ background: "var(--color-primary-mid)" }}
            onClick={() => setStep(preview ? "preview" : "paste")}
          >
            Try again
          </button>
          {manualButton}
        </>
      )}

      {askingConsent && (
        <ConfirmSheet
          message={AI_CONSENT_LEAD}
          detail={AI_CONSENT_TEXT}
          confirmLabel={AI_CONSENT_ACCEPT_LABEL}
          cancelLabel={AI_CONSENT_MANUAL_LABEL}
          busy={savingConsent}
          onConfirm={acceptConsent}
          onCancel={declineConsent}
        />
      )}
    </div>
  )
}
