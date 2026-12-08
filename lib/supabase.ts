import { createClient, SupabaseClient, Session } from "@supabase/supabase-js"
import { isEmailConfirmed } from "./emailVerified"
import { ParsedSchedule, DoseState, DoseLogDay, FoodGroup, FoodProgress, ReactionRamp, PreviousRamp } from "./types"
import { getCalendarPosition, todayDateString } from "./schedule"
import { avatarPathFromStored } from "./avatar"
import type { ConsentRecord, ConsentChoice } from "./consent"

// Captured at module evaluation time so Turbopack can inline them as literals
// during static export builds — process.env is not available at runtime in Capacitor.
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

let _client: SupabaseClient | null = null

export function getClient(): SupabaseClient {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  }
  return _client
}

export async function getSession(): Promise<Session | null> {
  const { data: { session } } = await getClient().auth.getSession()
  // A session without a confirmed email counts as signed out, so every page sends it to /login.
  if (session && !isEmailConfirmed(session.user)) return null
  return session
}

export async function signOut(): Promise<void> {
  const { error } = await getClient().auth.signOut()
  if (error) throw error
}

async function getFamilyId(): Promise<string> {
  const { data: { session }, error: sessionError } = await getClient().auth.getSession()
  if (sessionError || !session) throw new Error("Not authenticated")
  const { data, error } = await getClient()
    .from("profiles")
    .select("family_id")
    .eq("id", session.user.id)
    .single()
  if (error || !data) throw new Error("Profile not found for authenticated user")
  return data.family_id as string
}

export async function fetchSchedule(): Promise<ParsedSchedule | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("schedules")
    .select("parsed_data")
    .eq("family_id", familyId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  return data.parsed_data as ParsedSchedule
}

export async function saveSchedule(schedule: ParsedSchedule): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("schedules")
    .upsert(
      { family_id: familyId, parsed_data: schedule, updated_at: new Date().toISOString() },
      { onConflict: "family_id" }
    )
  if (error) throw error
}

export async function fetchDoseState(): Promise<DoseState | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("dose_state")
    .select("checked_foods, completed_days, morning_skipped, evening_skipped, cycle_start_date, skip_count, recommended_food_counts")
    .eq("family_id", familyId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const cycleStartDate = data.cycle_start_date as string
  const skipCount = (data.skip_count as number) ?? 0
  const { week, day } = getCalendarPosition(cycleStartDate, skipCount)
  return {
    currentWeek: week,
    currentDay: day,
    checkedFoods: data.checked_foods as Record<string, boolean>,
    completedDays: (data.completed_days ?? {}) as Record<string, Record<string, boolean>>,
    morningSkipped: data.morning_skipped ?? false,
    eveningSkipped: data.evening_skipped ?? false,
    cycleStartDate,
    skipCount,
    recommendedFoodCounts: (data.recommended_food_counts ?? {}) as Record<string, Record<string, number>>,
  }
}

export async function saveRecommendedGiven(counts: Record<string, Record<string, number>>): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_state")
    .update({
      recommended_food_counts: counts,
      updated_at: new Date().toISOString(),
    })
    .eq("family_id", familyId)
  if (error) throw error
}

export async function fetchFamilyName(): Promise<string | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("child_name, name")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return (data.child_name as string | null) || (data.name as string | null) || null
}

export async function fetchFoodGroups(): Promise<FoodGroup[]> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("food_groups")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return (data.food_groups ?? []) as FoodGroup[]
}

export async function saveFoodGroups(groups: FoodGroup[]): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ food_groups: groups })
    .eq("id", familyId)
  if (error) throw error
}

export async function saveFamilyConfig(
  name: string,
  appointmentDate: string | null
): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    // D5: the name is optional; onboarded_at marks onboarding done without it.
    .update({ name: name.trim(), child_name: name.trim() || null, next_appointment_date: appointmentDate, onboarded_at: new Date().toISOString() })
    .eq("id", familyId)
  if (error) throw error
}

export async function saveFamilyName(name: string): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ name })
    .eq("id", familyId)
  if (error) throw error
}

/** D5: the name is optional; an empty name clears it. */
export async function saveChildName(name: string): Promise<void> {
  const familyId = await getFamilyId()
  const trimmed = name.trim()
  const { error } = await getClient()
    .from("families")
    .update({ child_name: trimmed || null, name: trimmed })
    .eq("id", familyId)
  if (error) throw error
}

/** The signed-in user's access token, for API routes that require sign-in (D3). */
export async function getAccessToken(): Promise<string> {
  const session = await getSession()
  if (!session) throw new Error("Not authenticated")
  return session.access_token
}

/**
 * D3, D4: uploads to the private bucket through the server, which picks the
 * family from the sign-in token and saves the path. Returns a short-lived link
 * for display.
 */
export async function uploadChildPhoto(file: File): Promise<string> {
  const token = await getAccessToken()
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
  const form = new FormData()
  form.append("file", file)
  const res = await fetch(`${apiBase}/api/upload-photo`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  })
  let data: { path?: string; error?: string } = {}
  try { data = await res.json() } catch {}
  if (!res.ok || !data.path) throw new Error(data.error ?? "Photo upload failed. Try again.")
  const url = await signedAvatarUrl(data.path)
  if (!url) throw new Error("Photo saved, but it couldn't be shown. Reopen the screen.")
  return url
}

async function signedAvatarUrl(path: string): Promise<string | null> {
  const { data, error } = await getClient().storage.from("avatars").createSignedUrl(path, 60 * 60)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

/** D4: a short-lived signed link to the family's private photo, or null. */
export async function fetchChildPhotoUrl(): Promise<string | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("child_photo_url")
    .eq("id", familyId)
    .single()
  if (error) throw error
  const path = avatarPathFromStored(data.child_photo_url as string | null)
  return path ? signedAvatarUrl(path) : null
}

/** D5: removes the photo file and clears the field. */
export async function removeChildPhoto(): Promise<void> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("child_photo_url")
    .eq("id", familyId)
    .single()
  if (error) throw error
  const { data: files } = await getClient().storage.from("avatars").list(familyId)
  const paths = (files ?? []).map(f => `${familyId}/${f.name}`)
  const stored = avatarPathFromStored(data.child_photo_url as string | null)
  if (stored && !paths.includes(stored)) paths.push(stored)
  if (paths.length) {
    const { error: removeError } = await getClient().storage.from("avatars").remove(paths)
    if (removeError) throw removeError
  }
  const { error: clearError } = await getClient()
    .from("families")
    .update({ child_photo_url: null })
    .eq("id", familyId)
  if (clearError) throw clearError
}

/** D8: the signed-in user's AI consent answer, or null if none is stored. */
export async function fetchAiConsent(): Promise<ConsentRecord | null> {
  const session = await getSession()
  if (!session) throw new Error("Not authenticated")
  const { data, error } = await getClient()
    .from("profiles")
    .select("ai_consent, ai_consent_version, ai_consent_at")
    .eq("id", session.user.id)
    .single()
  if (error) throw error
  return {
    choice: (data.ai_consent as ConsentChoice | null) ?? null,
    version: (data.ai_consent_version as string | null) ?? null,
    at: (data.ai_consent_at as string | null) ?? null,
  }
}

/** D8: stores the answer with the server's time and the version of the text shown. */
export async function recordAiConsent(choice: ConsentChoice, version: string): Promise<void> {
  const { error } = await getClient().rpc("record_ai_consent", { p_choice: choice, p_version: version })
  if (error) throw error
}

/** D5: onboarding is done when onboarded_at is set, or (before build 6) a name was saved. */
export async function fetchOnboarded(): Promise<boolean> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("onboarded_at, child_name, name")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return !!data.onboarded_at || !!(data.child_name as string | null)?.trim() || !!(data.name as string | null)?.trim()
}

export async function markOnboarded(): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ onboarded_at: new Date().toISOString() })
    .eq("id", familyId)
  if (error) throw error
}

/** D12: deletes the account through the server (it needs the service role). */
/** emailSent: whether the deletion confirmation email went out (best effort, never blocks deletion). */
export async function deleteAccount(): Promise<{ emailSent: boolean }> {
  const token = await getAccessToken()
  const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? ""
  let res: Response
  try {
    res = await fetch(`${apiBase}/api/delete-account`, { method: "POST", headers: { Authorization: `Bearer ${token}` } })
  } catch {
    throw new Error("No connection. Nothing was deleted. Try again.")
  }
  let data: { error?: string; emailSent?: boolean } = {}
  try { data = await res.json() } catch {}
  if (!res.ok) throw new Error(data.error ?? "Couldn't delete your account. Try again.")
  await getClient().auth.signOut().catch(() => {})
  return { emailSent: data.emailSent === true }
}

export async function fetchAppointmentDate(): Promise<string | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("next_appointment_date")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return data.next_appointment_date as string | null
}

export async function saveAppointmentDate(date: string | null): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ next_appointment_date: date })
    .eq("id", familyId)
  if (error) throw error
}

export async function fetchFliesToAppointments(): Promise<boolean> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("flies_to_appointments")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return data.flies_to_appointments as boolean
}

export async function saveFliesToAppointments(value: boolean): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ flies_to_appointments: value })
    .eq("id", familyId)
  if (error) throw error
}

export async function fetchDoseLogDaysInRange(startDate: string, endDate: string): Promise<DoseLogDay[]> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("dose_log")
    .select("id, week, day, session, checked_foods, completed_at, dose_date, ramp_finalized, is_skipped, schedule_snapshot")
    .eq("family_id", familyId)
    .eq("session", "day")
    .gte("dose_date", startDate)
    .lte("dose_date", endDate)
    .order("dose_date", { ascending: false })
  if (error) throw error
  if (!data) return []
  return data.map(dayRow => ({
    id: dayRow.id as string,
    week: dayRow.week as number,
    day: dayRow.day as number,
    completedAt: dayRow.completed_at as string,
    doseDate: dayRow.dose_date as string,
    rampFinalized: dayRow.ramp_finalized as boolean,
    checkedFoods: (dayRow.checked_foods ?? {}) as Record<string, boolean>,
    scheduleSnapshot: (dayRow.schedule_snapshot ?? null) as ParsedSchedule | null,
    morningSkipped: false,
    eveningSkipped: false,
  }))
}

export async function fetchEarliestDoseLogDate(): Promise<string | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("dose_log")
    .select("dose_date")
    .eq("family_id", familyId)
    .eq("session", "day")
    .order("dose_date", { ascending: true })
    .limit(1)
  if (error) throw error
  if (!data || data.length === 0) return null
  return data[0].dose_date as string
}

export async function updateDoseLogCheckedFoods(
  id: string,
  checkedFoods: Record<string, boolean>,
  isSkipped: boolean
): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_log")
    .update({ checked_foods: checkedFoods, is_skipped: isSkipped })
    .eq("id", id)
    .eq("family_id", familyId)
  if (error) throw error
}

export async function upsertCheckedFood(
  doseDate: string,
  key: string,
  value: boolean,
  week: number,
  day: number,
  scheduleSnapshot: object
): Promise<void> {
  const { error } = await getClient().rpc("upsert_checked_food", {
    p_dose_date: doseDate,
    p_key: key,
    p_value: value,
    p_week: week,
    p_day: day,
    p_schedule_snapshot: scheduleSnapshot,
  })
  if (error) throw error
}

export async function ensureDoseLogDay(
  doseDate: string,
  week: number,
  day: number,
  scheduleSnapshot: object
): Promise<void> {
  const { error } = await getClient().rpc("ensure_dose_log_day", {
    p_dose_date: doseDate,
    p_week: week,
    p_day: day,
    p_schedule_snapshot: scheduleSnapshot,
  })
  if (error) throw error
}

// Plain UPDATE, not an RPC — no merge semantics needed, this just flips
// one boolean once nightly finalization has applied ramp advancement for
// this calendar day, so a later re-run treats it as already-processed.
export async function markRampFinalized(doseDate: string): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_log")
    .update({ ramp_finalized: true })
    .eq("family_id", familyId)
    .eq("dose_date", doseDate)
    .eq("session", "day")
  if (error) throw error
}

export async function deleteDoseLogDays(ids: string[]): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_log")
    .delete()
    .eq("family_id", familyId)
    .in("id", ids)
  if (error) throw error
}

export async function deleteAllDoseLogDays(): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_log")
    .delete()
    .eq("family_id", familyId)
  if (error) throw error
}

export async function savePushSubscription(sub: {
  endpoint: string
  p256dh: string
  auth: string
}): Promise<void> {
  const familyId = await getFamilyId()
  const { data: { session } } = await getClient().auth.getSession()
  if (!session) throw new Error("Not authenticated")
  const { error } = await getClient()
    .from("push_subscriptions")
    .upsert(
      { user_id: session.user.id, family_id: familyId, endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
      { onConflict: "user_id,endpoint" }
    )
  if (error) throw error
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  const { data: { session } } = await getClient().auth.getSession()
  if (!session) return
  const { error } = await getClient()
    .from("push_subscriptions")
    .delete()
    .eq("user_id", session.user.id)
    .eq("endpoint", endpoint)
  if (error) throw error
}

export async function fetchNotificationSettings(): Promise<{
  morningReminder: string
  eveningReminder: string
  timezone: string
}> {
  const { data: { session } } = await getClient().auth.getSession()
  if (!session) throw new Error("Not authenticated")
  const { data, error } = await getClient()
    .from("profiles")
    .select("morning_reminder, evening_reminder, reminder_timezone")
    .eq("id", session.user.id)
    .single()
  if (error) throw error
  return {
    morningReminder: (data.morning_reminder as string | null)?.slice(0, 5) ?? "08:00",
    eveningReminder: (data.evening_reminder as string | null)?.slice(0, 5) ?? "18:00",
    timezone: (data.reminder_timezone as string | null) ?? "America/New_York",
  }
}

export async function saveTimezone(timezone: string): Promise<void> {
  const { data: { session } } = await getClient().auth.getSession()
  if (!session) return
  await getClient()
    .from("profiles")
    .update({ reminder_timezone: timezone })
    .eq("id", session.user.id)
}

export async function saveNotificationSettings(
  morningReminder: string,
  eveningReminder: string,
  timezone: string
): Promise<void> {
  const { data: { session } } = await getClient().auth.getSession()
  if (!session) throw new Error("Not authenticated")
  const { error } = await getClient()
    .from("profiles")
    .update({ morning_reminder: morningReminder, evening_reminder: eveningReminder, reminder_timezone: timezone })
    .eq("id", session.user.id)
  if (error) throw error
}

export async function saveCheckedState(
  checkedFoods: Record<string, boolean>,
  completedDays: Record<string, Record<string, boolean>>
): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_state")
    .update({
      checked_foods: checkedFoods,
      completed_days: completedDays,
      updated_at: new Date().toISOString(),
    })
    .eq("family_id", familyId)
  if (error) throw error
}

export async function saveDoseState(state: DoseState): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("dose_state")
    .upsert(
      {
        family_id: familyId,
        current_week: state.currentWeek,
        current_day: state.currentDay,
        checked_foods: state.checkedFoods,
        completed_days: state.completedDays ?? {},
        morning_skipped: state.morningSkipped ?? false,
        evening_skipped: state.eveningSkipped ?? false,
        cycle_start_date: state.cycleStartDate,
        skip_count: state.skipCount,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "family_id" }
    )
  if (error) throw error
}

export async function fetchVisitNumber(): Promise<string | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("visit_number")
    .eq("id", familyId)
    .single()
  if (error) throw error
  return (data.visit_number as string | null) ?? null
}

export async function saveVisitNumber(visitNumber: string | null): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ visit_number: visitNumber })
    .eq("id", familyId)
  if (error) throw error
}

/**
 * The families row written when a cycle is archived (Re-parse and New Cycle).
 * Pure, so tests can pin exactly which columns change. `foodGroups` null
 * leaves food_groups untouched; an array (possibly empty) replaces it.
 */
export function buildCycleFamiliesUpdate(
  previousCycles: object[],
  // undefined: leave visit_number as it is (the stored visit could not be read).
  visitNumber: string | null | undefined,
  newAppointmentDate: string | null,
  foodGroups: FoodGroup[] | null
): Record<string, unknown> {
  // A new cycle means the old cycle's reaction-ramp exceptions no longer
  // apply (silent, same as the treatment_food_progress/dose_state resets).
  const clearedRamp: ReactionRamp = {
    active: false,
    startedAt: "",
    rampDay: 0,
    startedAtWeek: 0,
    startedAtDay: 0,
    treatmentFoods: [],
    maintenanceFoods: [],
  }
  return {
    previous_cycles: previousCycles,
    ...(visitNumber !== undefined ? { visit_number: visitNumber } : {}),
    next_appointment_date: newAppointmentDate,
    reaction_ramp: clearedRamp,
    ...(foodGroups ? { food_groups: foodGroups } : {}),
  }
}

export async function archiveAndStartNewCycle(
  currentSchedule: ParsedSchedule | null,
  newSchedule: ParsedSchedule,
  visitNumber: string | null | undefined,
  newAppointmentDate: string | null,
  foodGroups: FoodGroup[] | null
): Promise<void> {
  const familyId = await getFamilyId()

  // 1. Read current previous_cycles array
  const { data: familyData, error: familyReadError } = await getClient()
    .from("families")
    .select("previous_cycles")
    .eq("id", familyId)
    .single()
  if (familyReadError) throw familyReadError

  const existingCycles = (familyData.previous_cycles ?? []) as object[]
  const archivedEntry = currentSchedule
    ? { schedule: currentSchedule, archivedAt: new Date().toISOString() }
    : null
  const newCycles = archivedEntry ? [...existingCycles, archivedEntry] : existingCycles

  // 2. Update families: archive, upcoming visit, appointment date, pruned
  // food groups (Slice 2a), and clear any active reaction ramp.
  const { error: familyUpdateError } = await getClient()
    .from("families")
    .update(buildCycleFamiliesUpdate(newCycles, visitNumber, newAppointmentDate, foodGroups))
    .eq("id", familyId)
  if (familyUpdateError) throw familyUpdateError

  // 3. Replace schedule
  const { error: scheduleError } = await getClient()
    .from("schedules")
    .upsert(
      { family_id: familyId, parsed_data: newSchedule, updated_at: new Date().toISOString() },
      { onConflict: "family_id" }
    )
  if (scheduleError) throw scheduleError

  // 4. Reset dose_state
  const today = todayDateString()
  const { error: doseError } = await getClient()
    .from("dose_state")
    .upsert(
      {
        family_id: familyId,
        current_week: 1,
        current_day: 1,
        checked_foods: {},
        completed_days: {},
        morning_skipped: false,
        evening_skipped: false,
        cycle_start_date: today,
        skip_count: 0,
        recommended_food_counts: {},
        updated_at: new Date().toISOString(),
      },
      { onConflict: "family_id" }
    )
  if (doseError) throw doseError
}

export async function fetchFoodProgress(): Promise<Map<string, FoodProgress>> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("treatment_food_progress")
    .select("food_name, week, day, completed_days, last_completed_at, anchor_week, anchor_day, anchor_at")
    .eq("family_id", familyId)
  if (error) throw error
  const map = new Map<string, FoodProgress>()
  for (const row of data ?? []) {
    map.set(row.food_name as string, {
      foodName: row.food_name as string,
      week: row.week as number,
      day: row.day as number,
      completedDays: row.completed_days as number,
      lastCompletedAt: row.last_completed_at as string | null,
      anchorWeek: row.anchor_week as number,
      anchorDay: row.anchor_day as number,
      anchorAt: row.anchor_at as string,
    })
  }
  return map
}

export async function saveFoodProgress(
  progress: Map<string, FoodProgress>
): Promise<void> {
  const familyId = await getFamilyId()
  const now = new Date().toISOString()
  const rows = [...progress.values()].map(fp => ({
    family_id: familyId,
    food_name: fp.foodName,
    week: fp.week,
    day: fp.day,
    completed_days: fp.completedDays,
    last_completed_at: fp.lastCompletedAt,
    anchor_week: fp.anchorWeek,
    anchor_day: fp.anchorDay,
    anchor_at: fp.anchorAt,
    updated_at: now,
  }))
  // D9: a hand-entered plan may have no treatment foods yet.
  if (rows.length === 0) return
  const { error } = await getClient()
    .from("treatment_food_progress")
    .upsert(rows, { onConflict: "family_id,food_name" })
  if (error) throw error
}

export async function seedFoodProgress(
  entries: { foodName: string; week: number; day: number }[]
): Promise<Map<string, FoodProgress>> {
  const anchorAt = new Date().toISOString()
  const progress = new Map<string, FoodProgress>()
  for (const entry of entries) {
    progress.set(entry.foodName, {
      foodName: entry.foodName,
      week: entry.week,
      day: entry.day,
      completedDays: entry.day - 1,
      lastCompletedAt: null,
      anchorWeek: entry.week,
      anchorDay: entry.day,
      anchorAt,
    })
  }
  await saveFoodProgress(progress)
  return progress
}

export async function clearFoodProgress(): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("treatment_food_progress")
    .delete()
    .eq("family_id", familyId)
  if (error) throw error
}

export async function resetFoodProgress(week: number, day: number): Promise<void> {
  const familyId = await getFamilyId()
  const { data: existing, error: fetchError } = await getClient()
    .from("treatment_food_progress")
    .select("food_name")
    .eq("family_id", familyId)
  if (fetchError) throw fetchError
  if (!existing || existing.length === 0) return
  const now = new Date().toISOString()
  const rows = existing.map(row => ({
    family_id: familyId,
    food_name: row.food_name as string,
    week,
    day,
    completed_days: day - 1,
    last_completed_at: null as string | null,
    updated_at: now,
  }))
  const { error } = await getClient()
    .from("treatment_food_progress")
    .upsert(rows, { onConflict: "family_id,food_name" })
  if (error) throw error
}

export async function fetchReactionRamp(): Promise<ReactionRamp | null> {
  const familyId = await getFamilyId()
  const { data, error } = await getClient()
    .from("families")
    .select("reaction_ramp")
    .eq("id", familyId)
    .single()
  if (error) throw error
  const ramp = data.reaction_ramp as ReactionRamp | { active: false }
  if (!ramp || !ramp.active) return null
  return ramp as ReactionRamp
}

export async function saveReactionRamp(ramp: ReactionRamp): Promise<void> {
  const familyId = await getFamilyId()
  const { error } = await getClient()
    .from("families")
    .update({ reaction_ramp: ramp })
    .eq("id", familyId)
  if (error) throw error
}

export async function appendPreviousRamp(entry: PreviousRamp): Promise<void> {
  const familyId = await getFamilyId()
  const { data: familyData, error: readError } = await getClient()
    .from("families")
    .select("previous_ramps")
    .eq("id", familyId)
    .single()
  if (readError) throw readError
  const existing = (familyData.previous_ramps ?? []) as PreviousRamp[]
  if (existing.some(r => r.startedAt === entry.startedAt)) return
  const { error: writeError } = await getClient()
    .from("families")
    .update({ previous_ramps: [...existing, entry] })
    .eq("id", familyId)
  if (writeError) throw writeError
}
