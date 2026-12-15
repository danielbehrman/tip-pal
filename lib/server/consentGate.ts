// D8, Task 64: the parse route calls Anthropic only for an account whose stored
// answer is "granted" on the current consent text. Reads the profile with the
// service role, so nothing the client sends can change the answer.
import type { SupabaseClient } from "@supabase/supabase-js"
import { AI_CONSENT_VERSION } from "../consent"

export async function aiConsentGranted(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("profiles")
    .select("ai_consent, ai_consent_version")
    .eq("id", userId)
    .single()
  return !error && data?.ai_consent === "granted" && data?.ai_consent_version === AI_CONSENT_VERSION
}
