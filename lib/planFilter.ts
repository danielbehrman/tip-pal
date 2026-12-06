// D6: on-device filter. Runs before anything leaves the phone. Keeps only lines
// under recognised food, medication and next-visit headers, then removes the
// identifiers it can find. The result is shown in the preview (D7) exactly as sent.
// No automated filter is perfect; the preview is the user's check.

export type FilterResult =
  | { ok: true; text: string; sections: string[]; keptLines: number; droppedLines: number }
  | { ok: false; reason: "no-sections" }

const UNIT = String.raw`(?:mg|g|grams?|ml|mL|tsp|tbsp|teaspoons?|tablespoons?|cups?|oz|ounces?|pieces?|pcs|tablets?|tabs?|puffs?|drops?|muffins?|crackers?|nuts?|scoops?|slices?|each|units?)`
const DOSE = new RegExp(String.raw`\d+(?:[.,/]\d+)?\s*${UNIT}\b`, "i")

// Section headers whose foods or medications we send.
const KEEP_HEADER = [
  /\bmaintenance\b/i,
  /\bdaily\b/i,
  /\bweekly\b/i,
  /\b\d+\s*(?:x|times)?\s*(?:\/|per|a)\s*(?:week|wk)\b/i,
  /\bper\s+week\b/i,
  /\bdays?\s+\d+(?:\s*,\s*\d+)*\b/i,
  /\btreatment\b/i,
  /\bescalat/i,
  /\bup-?dos/i,
  /\brecommended\b/i,
  /\bsuggested\s+foods?\b/i,
  /\bmedications?\b/i,
  /\bmedicines?\b/i,
]
// Headers whose content never leaves the phone, even if a keep word also matches.
const DROP_HEADER = [
  // Fix round bug 1: the portal's prescription history, not the plan's own medications.
  /\b(?:current|home|active|outpatient)\s+medications?\b/i, /\bmedications?\s+administered\b/i,
  /\bmedications?\s+(?:list|history|reconciliation)\b/i, /\bprescriptions?\b/i,
  // Fix round bug 3.
  /\bconsiderations?\b/i, /\bprecautions?\b/i,
  /\bscenario\b/i, /\bemergency\b/i, /\bepinephrine\b/i, /\bepi-?pen\b/i, /\banaphyla/i,
  /\bassessment\b/i, /\bplan of care\b/i, /\bhistory\b/i, /\bnotes?\b/i, /\bsummary\b/i,
  /\bimpression\b/i, /\bdiagnos/i, /\bvitals?\b/i, /\bobservation\b/i, /\bsubjective\b/i,
  /\bobjective\b/i, /\breactions?\b/i, /\bpatient\b/i, /\bdemographics?\b/i, /\bcontact\b/i,
  /\binsurance\b/i, /\bsignature\b/i, /\bsigned\b/i, /\binstructions?\b/i, /\bcomments?\b/i,
]
// A line that names the next visit or appointment. Kept wherever it appears, with its date.
// "Follow up" counts only at the start of a line, so "Pulmonary Follow-Up" is not a visit.
const NEXT_VISIT = /\b(?:next\s+(?:visit|appointment|appt)|return\s+visit)\b|^[\s\-•*>]*follow[-\s]?up\b/i
// Fix round bug 2: the portal's Reminders table gives the appointment as "on or around <date>".
const AROUND_DATE = /\bon\s+or\s+around\s+(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{1,2}-\d{1,2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4})/i

// Labels whose values identify a person or a record. The whole line is dropped,
// and for name labels the words are remembered and removed from kept lines.
const ID_LABEL = /^\s*(?:patient(?:\s+(?:name|id|#|number))?|name|child|dob|date\s+of\s+birth|birth\s*date|mrn|medical\s+record(?:\s+(?:number|#|no\.?))?|record(?:\s+(?:number|#|no\.?|id))?|chart(?:\s+(?:number|#|id))?|account(?:\s+(?:number|#))?|id|address|street|city|phone|tel(?:ephone)?|mobile|cell|fax|e-?mail|parent(?:\/guardian)?|guardian|mother|father|caregiver|provider|physician|doctor|allergist|nurse|np|pa(?:-c)?|rn|attending|referring(?:\s+physician)?|clinician|signed\s+by|electronically\s+signed\s+by|insurance|member\s+id|ssn|visit\s+date|date\s+of\s+(?:visit|service))\s*[:#]/i
const NAME_LABEL = /^\s*(?:patient(?:\s+name)?|name|child|parent(?:\/guardian)?|guardian|mother|father|caregiver|provider|physician|doctor|allergist|nurse|np|pa(?:-c)?|rn|attending|referring(?:\s+physician)?|clinician|signed\s+by|electronically\s+signed\s+by)\s*[:#]\s*(.+)$/i
const CREDENTIAL = String.raw`(?:MD|DO|PhD|NP|PA-C|PA|RN|LPN|APRN|FNP|DNP|CRNP|MSN|BSN|FAAAAI|FACAAI)`
const DR_NAME = /\bDr\.?\s+((?:[A-Z][a-zA-Z'-]+\s*){1,3})/g
const CRED_NAME = new RegExp(String.raw`\b((?:[A-Z][a-zA-Z'-]+\s+){1,3})(?:[A-Z]\.\s+)?(?:[A-Z][a-zA-Z'-]+)?,?\s*${CREDENTIAL}\b`, "g")
const SIGNED = /\b(?:electronically\s+)?signed\s+by\s+((?:[A-Z][a-zA-Z'-]+\s*){1,3})/gi
// Lines that are clearly contact or sign-off chatter, even inside a kept section.
const CHATTER = /\b(?:call|questions?|contact\s+us|signed|portal|clinic|office|please\s+(?:call|contact))\b/i
// Page headers and footers that PDF exports repeat mid-section (patient details, page numbers).
const FOOTER = /\b(?:dob|d\.o\.b\.?|date\s+of\s+birth|mrn|medical\s+record|patient\s+id|page\s+\d+\s+of\s+\d+|printed|fax|e-?mail)\b/i

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
const PHONE = /(?:\+?1[\s.-]?)?\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g
const SSN = /\b\d{3}-\d{2}-\d{4}\b/g
const LONG_ID = new RegExp(String.raw`\b[A-Z]{0,5}-?\d{6,}\b(?!\s*${UNIT})`, "gi")
const PREFIXED_ID = /\b[A-Z]{2,5}-\d{3,}\b/g
const STREET = /\b\d{1,6}\s+(?:[A-Z][a-zA-Z]+\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Hwy|Highway|Cir|Circle|Ter|Terrace)\b\.?/g
const STATE_ZIP = /\b[A-Z]{2}\s+\d{5}(?:-\d{4})?\b/g
const SUITE = /\b(?:Suite|Ste|Apt|Unit)\.?\s*#?\s*\w+/gi
const DATE = [
  /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g,
  /\b\d{4}-\d{1,2}-\d{1,2}\b/g,
  /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}\b/gi,
]

function headerText(line: string): string {
  return line.replace(/^[\s#*\-•>]+/, "").replace(/[:\s]+$/, "").trim()
}

function wordCount(s: string): number {
  return s.split(/\s+/).filter(Boolean).length
}

type HeaderKind = "keep" | "drop" | null

/** A keep word counts only near the start, so "APPLY ... TWICE DAILY" is not a food section. */
function hasKeepWord(h: string): boolean {
  return KEEP_HEADER.some(r => {
    const m = r.exec(h)
    return !!m && wordCount(h.slice(0, m.index)) < 3
  })
}

/** Keep or drop by the word lists alone (no all-caps or colon guess). */
function classifyByWords(h: string): HeaderKind {
  if (!h || wordCount(h) > 8 || DOSE.test(h)) return null
  if (DROP_HEADER.some(r => r.test(h))) return "drop"
  // "Week 1: 50 mg" style rows are not headers; DOSE caught those. A bare
  // "Week 2" row inside a treatment section is not a header either.
  if (hasKeepWord(h)) return /^week\s+\d+$/i.test(h) ? null : "keep"
  return null
}

/** Fix round bug 4: "Recommended Foods (3-5x) times a week: 1 Apple, 1 Pear" starts a section. */
function inlineHeader(line: string): { kind: "keep" | "drop"; header: string } | null {
  const i = line.indexOf(":")
  if (i <= 0) return null
  const header = headerText(line.slice(0, i))
  const kind = classifyByWords(header)
  return kind ? { kind, header } : null
}

function classifyHeader(line: string): HeaderKind {
  // The skip rules ("Please skip SLIT, Maintenance Food and Treatment Foods for:") are not schedule content.
  if (/^[\s*]*please\s+skip\b.*:\s*$/i.test(line)) return "drop"
  const h = headerText(line)
  if (!h || wordCount(h) > 8 || DOSE.test(h)) return null
  const byWords = classifyByWords(h)
  if (byWords) return byWords
  if (/^week\s+\d+$/i.test(h)) return null
  const letters = h.replace(/[^A-Za-z]/g, "")
  const isAllCaps = letters.length >= 3 && letters === letters.toUpperCase()
  const endsWithColon = /:\s*$/.test(line)
  if (isAllCaps || endsWithColon) return "drop"
  return null
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function nameWords(value: string): string[] {
  return value
    .replace(new RegExp(String.raw`,?\s*${CREDENTIAL}\b\.?`, "g"), " ")
    .replace(/\bDr\.?\s+/g, " ")
    .split(/[\s,/()&]+/)
    .flatMap(w => w.split("-"))
    .map(w => w.replace(/[^A-Za-z'.]/g, "").replace(/\.$/, ""))
    .filter(w => w.length >= 2 && /^[A-Z]/.test(w))
}

/** Words from labelled name fields, "Dr." names, names with credentials and signatures. */
function harvestNames(lines: string[], knownNames: string[]): Set<string> {
  const names = new Set<string>()
  for (const n of knownNames) for (const w of n.split(/[\s-]+/)) if (w.trim().length >= 2) names.add(w.trim())
  for (const line of lines) {
    const m = line.match(NAME_LABEL)
    if (m) nameWords(m[1].replace(/\b(?:on|at)\b.*$/i, "")).forEach(w => names.add(w))
    for (const re of [DR_NAME, CRED_NAME, SIGNED]) {
      re.lastIndex = 0
      let mm: RegExpExecArray | null
      while ((mm = re.exec(line))) nameWords(mm[1]).forEach(w => names.add(w))
    }
  }
  // Never treat a schedule word as a name.
  for (const w of ["Week", "Day", "Daily", "Weekly", "Visit", "Next", "Continue", "Treatment", "Maintenance"]) names.delete(w)
  return names
}

function scrub(line: string, names: Set<string>, keepDates: boolean): string {
  let s = line
  s = s.replace(EMAIL, "").replace(SSN, "").replace(PHONE, "")
  s = s.replace(DR_NAME, "").replace(CRED_NAME, "").replace(SIGNED, "")
  s = s.replace(STREET, "").replace(SUITE, "").replace(STATE_ZIP, "")
  s = s.replace(PREFIXED_ID, "").replace(LONG_ID, "")
  if (!keepDates) for (const d of DATE) s = s.replace(d, "")
  for (const n of names) s = s.replace(new RegExp(String.raw`\b${escapeRe(n)}\b`, "gi"), "")
  return s.replace(/(^|\s)['’]s\b/g, "$1").replace(/\(\s*\)/g, "").replace(/\s+with\s*$/i, "").replace(/[ \t]{2,}/g, " ").replace(/\s+([,.;:])/g, "$1").trim()
}

export function filterPlanText(raw: string, opts: { knownNames: string[] }): FilterResult {
  const lines = (raw ?? "").replace(/\r\n?/g, "\n").split("\n")
  const names = harvestNames(lines, opts.knownNames.filter(Boolean))

  const out: string[] = []
  const sections: string[] = []
  let section: "keep" | "drop" = "drop"
  let kept = 0
  let nonBlank = 0
  let appointment: { text: string; time: number } | null = null

  for (const line of lines) {
    if (!line.trim()) continue
    nonBlank++

    const around = line.match(AROUND_DATE)
    if (around) {
      // Only the phrase and date leave the device, never the rest of the line.
      const time = Date.parse(around[1]) || Number.MAX_SAFE_INTEGER
      if (!appointment || time < appointment.time) appointment = { text: `on or around ${around[1]}`, time }
      continue
    }

    if (NEXT_VISIT.test(line) && !ID_LABEL.test(line)) {
      const s = scrub(line, names, true)
      if (s) { if (out.length) out.push(""); out.push(s); kept++ }
      continue
    }
    if (ID_LABEL.test(line)) continue

    const inline = classifyHeader(line) ? null : inlineHeader(line)
    if (inline) {
      section = inline.kind
      if (inline.kind === "keep") {
        const s = scrub(line, names, false)
        sections.push(inline.header)
        if (out.length) out.push("")
        out.push(s)
        kept++
      }
      continue
    }

    const kind = classifyHeader(line)
    if (kind) {
      section = kind
      if (kind === "keep") {
        const h = headerText(line)
        sections.push(h)
        if (out.length) out.push("")
        out.push(h)
        kept++
      }
      continue
    }
    if (section !== "keep") continue
    if (CHATTER.test(line) || FOOTER.test(line)) continue
    // Long narrative with no number is not schedule content.
    if (!/\d/.test(line) && wordCount(line) > 6) continue

    const s = scrub(line, names, false)
    if (s && /[A-Za-z0-9]/.test(s)) { out.push(s); kept++ }
  }

  if (sections.length === 0) return { ok: false, reason: "no-sections" }
  if (appointment) { if (out.length) out.push(""); out.push(`Next appointment: ${appointment.text}`); kept++ }
  return { ok: true, text: out.join("\n").trim(), sections, keptLines: kept, droppedLines: nonBlank - kept }
}
