// D8: AI consent. The text and its version travel together: change the text,
// bump the version (lib/consent.test.ts pins the pair), and every user is asked again.
export const AI_CONSENT_VERSION = "2026-12-05.1"

// Task 64: asked the first time a parse starts (no longer at sign-up). The sheet shows
// the lead as its heading and AI_CONSENT_TEXT under it; together they are AI_CONSENT_PROMPT.
export const AI_CONSENT_LEAD = "Optional: use AI to read my plan."

export const AI_CONSENT_TEXT =
  "To build your schedule, Tip Pal sends the food, medication and next-visit parts of the plan you paste to Anthropic, our AI provider. " +
  "Identifiers it finds are removed first, and you see exactly what will be sent before anything leaves your phone. " +
  "We save only the resulting schedule, never the text you paste. " +
  "You can say no and enter foods by hand. You can change your answer the next time you parse."

export const AI_CONSENT_PROMPT = `${AI_CONSENT_LEAD} ${AI_CONSENT_TEXT}`
export const AI_CONSENT_ACCEPT_LABEL = "Use AI to read my plan"
export const AI_CONSENT_MANUAL_LABEL = "Enter foods by hand"

export type ConsentChoice = "granted" | "declined"

export interface ConsentRecord {
  choice: ConsentChoice | null
  version: string | null
  at: string | null
}

/** Parse may run only with a "granted" answer to the current text. */
export function consentAllowsParse(rec: ConsentRecord | null): boolean {
  return !!rec && rec.choice === "granted" && rec.version === AI_CONSENT_VERSION
}
