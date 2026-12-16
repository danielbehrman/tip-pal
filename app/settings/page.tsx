"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  getSession,
  fetchSchedule,
  saveSchedule,
  fetchDoseLogDaysInRange,
  fetchFamilyName,
  fetchAppointmentDate,
  fetchDoseState,
  fetchNotificationSettings,
  fetchFoodGroups,
  saveChildName,
  uploadChildPhoto,
  removeChildPhoto,
  fetchChildPhotoUrl,
  markOnboarded,
  deleteAccount,
  saveAppointmentDate,
  fetchFliesToAppointments,
  saveFliesToAppointments,
  saveDoseState,
  saveNotificationSettings,
  savePushSubscription,
  deletePushSubscription,
  saveFoodGroups,
  signOut,
  fetchVisitNumber,
  saveVisitNumber,
  fetchFoodProgress,
  saveFoodProgress,
  fetchReactionRamp,
  saveReactionRamp,
} from "@/lib/supabase"
import { isNative } from "@/lib/platform"
import { DoseState, ParsedSchedule, FoodGroup, FoodProgress, ReactionRamp, Medication } from "@/lib/types"
import GroupsManager from "@/components/GroupsManager"
import FoodPositionStepper from "@/components/FoodPositionStepper"
import TravelDayToggle from "@/components/TravelDayToggle"
import { getGlobalPosition, getMedicationSessions, todayDateString } from "@/lib/schedule"
import ConfirmSheet from "@/components/ui/ConfirmSheet"
import { useUnsavedChangesGuard } from "@/components/UnsavedChanges"
import { isDirty, snapshot } from "@/lib/unsavedChanges"
import type { SettingsSaveFields } from "@/lib/settingsFields"
import MedicationRows, { useCheckedTodayNote } from "@/components/MedicationRows"
import { NOTE_CANCELLED_TEXT, allRows, editsNeedingNote, medCheckedToday, medicationsProblem } from "@/lib/medicationEdit"

const APP_VERSION = "0.1.0"

function urlBase64ToBuffer(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const view = new Uint8Array(buffer)
  for (let i = 0; i < rawData.length; i++) view[i] = rawData.charCodeAt(i)
  return buffer
}

function RowDivider() {
  return <div style={{ height: "0.5px", background: "var(--color-primary-border)", marginLeft: 16 }} />
}

const DELETED_EMAIL_SENT = "We sent a confirmation to your email address."
// The deletion is complete either way; the email is best effort.
const DELETED_EMAIL_NOT_SENT = "We couldn't send the confirmation email, but your account and data are deleted."

export default function SettingsPage() {
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [childName, setChildName] = useState("")
  const [childPhotoUrl, setChildPhotoUrl] = useState<string | null>(null)
  const [photoUploading, setPhotoUploading] = useState(false)
  const [photoError, setPhotoError] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const [appointmentDate, setAppointmentDate] = useState("")
  const [fliesToAppointments, setFliesToAppointments] = useState(false)
  const [foodProgress, setFoodProgress] = useState<Map<string, FoodProgress>>(new Map())
  const [existingDoseState, setExistingDoseState] = useState<DoseState | null>(null)
  const [morningReminder, setMorningReminder] = useState("08:00")
  const [eveningReminder, setEveningReminder] = useState("18:00")
  const [timezone, setTimezone] = useState("America/New_York")
  const [pushSupported, setPushSupported] = useState(false)
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [subscribing, setSubscribing] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deletedResult, setDeletedResult] = useState<{ emailSent: boolean } | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const appointmentDateLoaded = useRef(false)
  const fliesToAppointmentsLoaded = useRef(false)
  const [travelSaved, setTravelSaved] = useState(false)
  const [travelSaveError, setTravelSaveError] = useState<string | null>(null)
  const travelSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [visitNumber, setVisitNumber] = useState<string>("")
  const [schedule, setSchedule] = useState<ParsedSchedule | null>(null)
  // Task 71 C: medications edited here are stored when Save is tapped.
  const [medications, setMedications] = useState<Medication[]>([])
  // Task 72: the list as saved, which saved row each on-screen row is, and today's check marks.
  const [savedMeds, setSavedMeds] = useState<Medication[]>([])
  const [keptRows, setKeptRows] = useState<number[]>([])
  const [checkedToday, setCheckedToday] = useState<Record<string, boolean>>({})
  const { ask: askCheckedNote, sheet: checkedNoteSheet } = useCheckedTodayNote()
  const [foodGroups, setFoodGroups] = useState<FoodGroup[]>([])
  const [groupsSaved, setGroupsSaved] = useState(false)
  const groupsSavedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [activeRamp, setActiveRamp] = useState<ReactionRamp | null>(null)
  const [confirmingCancelRamp, setConfirmingCancelRamp] = useState(false)
  const [rampCancelError, setRampCancelError] = useState<string | null>(null)
  // Task 66: the fields the Save button saves, as last loaded or saved.
  const [savedFields, setSavedFields] = useState<string | null>(null)

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
  const pushAvailable = pushSupported && !!vapidPublicKey

  useEffect(() => {
    async function load() {
      let session
      try { session = await getSession() } catch { router.replace("/login"); return }
      if (!session) { router.replace("/login"); return }
      try {
        const [name, ds, notifSettings, groups, sched, photoUrl, vNum, progress, ramp] = await Promise.all([
          fetchFamilyName().catch(() => null),
          fetchDoseState().catch(() => null),
          fetchNotificationSettings().catch(() => null),
          fetchFoodGroups().catch(() => []),
          fetchSchedule().catch(() => null),
          fetchChildPhotoUrl().catch(() => null),
          fetchVisitNumber().catch(() => null),
          fetchFoodProgress().catch(() => new Map<string, FoodProgress>()),
          fetchReactionRamp().catch(() => null),
        ])
        let loadedAppointmentDate = ""
        try {
          const apptDate = await fetchAppointmentDate()
          loadedAppointmentDate = apptDate ?? ""
          setAppointmentDate(apptDate ?? "")
          appointmentDateLoaded.current = true
        } catch {}
        try {
          const flies = await fetchFliesToAppointments()
          setFliesToAppointments(flies)
          fliesToAppointmentsLoaded.current = true
        } catch {}
        if (name) setChildName(name)
        setChildPhotoUrl(photoUrl)
        if (ds) {
          setExistingDoseState(ds)
        }
        setFoodProgress(progress)
        setActiveRamp(ramp)
        if (notifSettings) {
          setMorningReminder(notifSettings.morningReminder)
          setEveningReminder(notifSettings.eveningReminder)
        }
        setFoodGroups(groups)
        if (sched) setSchedule(sched)
        setMedications(sched?.medications ?? [])
        setSavedMeds(sched?.medications ?? [])
        setKeptRows(allRows(sched?.medications ?? []))
        try {
          const [today] = await fetchDoseLogDaysInRange(todayDateString(), todayDateString())
          setCheckedToday(today?.checkedFoods ?? {})
        } catch {}
        if (vNum) setVisitNumber(vNum)
        setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone)
        // Task 66: the same values the fields above now hold.
        setSavedFields(snapshot({
          childName: name || "",
          appointmentDate: loadedAppointmentDate,
          visitNumber: vNum || "",
          morningReminder: notifSettings ? notifSettings.morningReminder : "08:00",
          eveningReminder: notifSettings ? notifSettings.eveningReminder : "18:00",
          medications: sched?.medications ?? [],
        } satisfies SettingsSaveFields))
      } catch {}
      setLoading(false)

      if ("serviceWorker" in navigator && "PushManager" in window) {
        setPushSupported(true)
        navigator.serviceWorker.ready.then(async (reg) => {
          const sub = await reg.pushManager.getSubscription()
          setPushSubscribed(!!sub)
        })
      }
    }
    load()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSubscribe() {
    if (!vapidPublicKey) return
    setSubscribing(true)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToBuffer(vapidPublicKey),
      })
      const json = sub.toJSON()
      await savePushSubscription({
        endpoint: json.endpoint!,
        p256dh: json.keys!.p256dh,
        auth: json.keys!.auth,
      })
      setPushSubscribed(true)
    } catch {}
    setSubscribing(false)
  }

  async function handleUnsubscribe() {
    setSubscribing(true)
    try {
      const reg = await navigator.serviceWorker.ready
      const sub = await reg.pushManager.getSubscription()
      if (sub) {
        await deletePushSubscription(sub.endpoint)
        await sub.unsubscribe()
        setPushSubscribed(false)
      }
    } catch {}
    setSubscribing(false)
  }

  async function handleTravelChange(value: boolean) {
    setFliesToAppointments(value)
    fliesToAppointmentsLoaded.current = true
    setTravelSaveError(null)
    try {
      await saveFliesToAppointments(value)
      setTravelSaved(true)
      if (travelSavedTimerRef.current) clearTimeout(travelSavedTimerRef.current)
      travelSavedTimerRef.current = setTimeout(() => setTravelSaved(false), 2000)
    } catch {
      setTravelSaveError("Save failed — please try again")
    }
  }

  async function handleGroupsChange(groups: FoodGroup[]) {
    setFoodGroups(groups)
    try {
      await saveFoodGroups(groups)
      setGroupsSaved(true)
      if (groupsSavedTimerRef.current) clearTimeout(groupsSavedTimerRef.current)
      groupsSavedTimerRef.current = setTimeout(() => setGroupsSaved(false), 2000)
    } catch {}
  }

  async function handleCancelRamp() {
    setRampCancelError(null)
    try {
      await saveReactionRamp({
        active: false,
        startedAt: "",
        rampDay: 0,
        startedAtWeek: 0,
        startedAtDay: 0,
        treatmentFoods: [],
        maintenanceFoods: [],
      })
      setActiveRamp(null)
      setConfirmingCancelRamp(false)
    } catch {
      setRampCancelError("Cancel failed — please try again")
    }
  }

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setPhotoUploading(true)
    setPhotoError(null)
    try {
      const url = await uploadChildPhoto(file)
      setChildPhotoUrl(url)
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : "Photo upload failed")
    } finally {
      setPhotoUploading(false)
      // Let the same file be picked again after a failure.
      e.target.value = ""
    }
  }

  // D5: the photo is removable.
  async function handleRemovePhoto() {
    setPhotoUploading(true)
    setPhotoError(null)
    try {
      await removeChildPhoto()
      setChildPhotoUrl(null)
    } catch {
      setPhotoError("Couldn't remove the photo. Try again.")
    } finally {
      setPhotoUploading(false)
    }
  }

  // D12: Delete Account.
  async function handleDeleteAccount() {
    setDeleting(true)
    setDeleteError(null)
    try {
      setDeletedResult(await deleteAccount())
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Couldn't delete your account. Try again.")
      setDeleting(false)
      setConfirmingDelete(false)
    }
  }

  async function saveFoodPosition(foodName: string, newWeek: number, newDay: number) {
    const fp = foodProgress.get(foodName)
    if (!fp) return
    const oldGlobal = getGlobalPosition(foodProgress)
    const updatedFp: FoodProgress = {
      ...fp,
      week: newWeek,
      day: newDay,
      completedDays: newDay - 1,
      anchorWeek: newWeek,
      anchorDay: newDay,
      anchorAt: new Date().toISOString(),
    }
    const nextProgress = new Map(foodProgress)
    nextProgress.set(foodName, updatedFp)
    setFoodProgress(nextProgress)

    setSaving(true)
    setSaveError(null)
    try {
      await saveFoodProgress(nextProgress)
      const newGlobal = getGlobalPosition(nextProgress)
      if ((newGlobal.week !== oldGlobal.week || newGlobal.day !== oldGlobal.day) && existingDoseState) {
        // Deliberately not touching cycleStartDate here: pinning it to every
        // position-changing correction walls off everything before it from ever
        // being backfilled or opened in History again, with no way to recover
        // those days once overwritten. cycleStartDate should only move on an
        // actual new-cycle reset (archiveAndStartNewCycle) or onboarding.
        await saveDoseState({
          ...existingDoseState,
          currentWeek: newGlobal.week,
          currentDay: newGlobal.day,
          checkedFoods: {},
        })
      }
      setSaved(true)
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setSaved(false), 2500)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Save failed — please try again")
    } finally {
      setSaving(false)
    }
  }

  // Task 71 B: every field that is stored only by Save (lib/settingsFields.ts).
  const editedFields: SettingsSaveFields = { childName, appointmentDate, visitNumber, morningReminder, eveningReminder, medications }

  /** Saves the fields the Save button covers. Returns null on success, or the error text. */
  async function saveOtherFields(): Promise<string | null> {
    // Task 71 C: check the medications before saving anything.
    const foodNames = schedule ? [...schedule.maintenanceFoods, ...schedule.weeklyFoods, ...schedule.treatmentFoods, ...(schedule.recommendedFoods ?? [])].map(f => f.name) : []
    const problem = medicationsProblem(medications, foodNames)
    if (problem) { setSaveError(problem); return problem }
    // Task 72: a note, not a block, when a medication checked today changes name or times per day.
    if (editsNeedingNote(savedMeds, keptRows, medications, checkedToday, getMedicationSessions).length > 0 && !(await askCheckedNote())) return NOTE_CANCELLED_TEXT
    setSaving(true)
    setSaveError(null)
    try {
      // D5: the name is optional. Clearing it must not send the family back to onboarding.
      if (!childName.trim()) await markOnboarded()
      await saveChildName(childName.trim())
      if (appointmentDateLoaded.current) {
        await saveAppointmentDate(appointmentDate || null)
      }
      await saveVisitNumber(visitNumber.trim() || null)
      await saveNotificationSettings(morningReminder, eveningReminder, timezone)
      // Task 71 C: only the medication list changes; the rest of the schedule is read fresh so nothing else is overwritten.
      const current = await fetchSchedule()
      if (current && snapshot(current.medications ?? []) !== snapshot(medications)) {
        const next = { ...current, medications }
        await saveSchedule(next)
        setSchedule(next)
      }
      setSavedMeds(medications)
      setKeptRows(allRows(medications))
      setSavedFields(snapshot(editedFields))
      setSaved(true)
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current)
      savedTimerRef.current = setTimeout(() => setSaved(false), 2500)
      return null
    } catch (err) {
      const message = err instanceof Error ? err.message : "Save failed — please try again"
      setSaveError(message)
      return message
    } finally {
      setSaving(false)
    }
  }

  // Task 66: prompt before leaving with unsaved edits to the fields above.
  const { requestLeave, sheet: unsavedSheet } = useUnsavedChangesGuard({
    dirty: isDirty(savedFields, editedFields),
    save: saveOtherFields,
  })

  function handleSignOut() {
    requestLeave(async () => {
      try { await signOut() } catch {}
      router.replace("/login")
    })
  }

  if (loading) return null

  // After Delete account succeeds: say it is done and whether the email went out.
  if (deletedResult) {
    return (
      <div className="flex flex-col min-h-screen items-center justify-center px-6 gap-4" style={{ background: "var(--color-bg)" }}>
        <h1 className="text-xl font-semibold" style={{ color: "var(--color-text-primary)" }}>Your account has been deleted</h1>
        <p className="text-sm text-center" style={{ color: "var(--color-text-secondary)" }}>
          {deletedResult.emailSent ? DELETED_EMAIL_SENT : DELETED_EMAIL_NOT_SENT}
        </p>
        <button
          className="w-full py-4 text-white text-base font-semibold rounded-xl"
          style={{ background: "var(--color-primary-mid)" }}
          onClick={() => router.replace("/login")}
        >
          Done
        </button>
      </div>
    )
  }

  return (
    <div className="flex flex-col min-h-screen" style={{ background: "var(--color-bg)" }}>
      {/* Orange header */}
      <header
        className="px-4 pb-4 flex items-center justify-between"
        style={{ background: "var(--color-primary)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 1.25rem)" }}
      >
        <h1 className="text-xl font-semibold text-white">Settings</h1>
        {/* Task 69: Save in the header, as on Edit Foods, so it is always visible. */}
        <button onClick={() => { saveOtherFields() }} disabled={saving} className="text-white font-semibold disabled:opacity-50" style={{ minHeight: 44 }}>
          {saving ? "Saving…" : saved ? "Saved" : "Save"}
        </button>
      </header>

      <div className="px-4 pt-6 pb-24 flex flex-col gap-6">
        {/* Task 69: a failed save shows at the top, under the Save button. */}
        {saveError && (
          <p className="text-sm" role="alert" style={{ color: "#dc2626" }}>{saveError}</p>
        )}

        {/* Child */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
            Child
          </p>
          <div
            className="bg-white rounded-xl overflow-hidden"
            style={{ border: "0.5px solid var(--color-primary-border)" }}
          >
            <div className="p-4 flex items-center gap-4">
              {/* Avatar */}
              <button
                type="button"
                className="relative shrink-0"
                onClick={() => photoInputRef.current?.click()}
                aria-label="Change child photo"
              >
                <div
                  className="rounded-full overflow-hidden flex items-center justify-center"
                  style={{ width: 60, height: 60, background: "var(--color-primary-light)", fontSize: 26 }}
                >
                  {childPhotoUrl ? (
                    <img src={childPhotoUrl} alt="Child" className="w-full h-full object-cover" />
                  ) : (
                    "🧒"
                  )}
                </div>
                <div
                  className="absolute bottom-0 right-0 rounded-full flex items-center justify-center"
                  style={{ width: 20, height: 20, background: "var(--color-primary-mid)", color: "#fff", fontSize: 11 }}
                >
                  {photoUploading ? "…" : "✎"}
                </div>
              </button>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoChange}
              />
              {/* Name */}
              <div className="flex-1">
                <input
                  type="text"
                  value={childName}
                  onChange={e => setChildName(e.target.value)}
                  placeholder="First name (optional)"
                  aria-label="Child's first name (optional)"
                  autoComplete="off"
                  className="w-full text-base bg-transparent outline-none"
                  style={{
                    color: "var(--color-text-primary)",
                    borderBottom: "1px solid var(--color-primary-border)",
                    paddingBottom: 4,
                  }}
                />
                {childPhotoUrl && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={photoUploading}
                    className="text-sm mt-2 disabled:opacity-50"
                    style={{ color: "var(--color-text-secondary)", minHeight: 44, textDecoration: "underline" }}
                  >
                    Remove photo
                  </button>
                )}
              </div>
            </div>
            {photoError && (
              <p className="px-4 pb-3 text-xs" style={{ color: "#dc2626" }}>{photoError}</p>
            )}
          </div>
        </div>

        {/* Program */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
            Program
          </p>
          <div
            className="bg-white rounded-xl overflow-hidden"
            style={{ border: "0.5px solid var(--color-primary-border)" }}
          >
            {/* Appointment date */}
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Next appointment</span>
              <input
                type="date"
                value={appointmentDate}
                onChange={e => setAppointmentDate(e.target.value)}
                className="text-sm bg-transparent text-right outline-none border-none"
                style={{ color: "var(--color-text-secondary)" }}
              />
            </div>
            <RowDivider />
            {/* Upcoming visit (Slice 2a): free text, the correction path after a Re-parse or New Cycle */}
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Upcoming visit</span>
              <input
                type="text"
                value={visitNumber}
                onChange={e => setVisitNumber(e.target.value)}
                placeholder="e.g. 12 or Tolerance Visit 1"
                className="text-sm bg-transparent text-right outline-none border-none w-44"
                style={{ color: "var(--color-text-secondary)" }}
              />
            </div>
            <RowDivider />
            {/* Travel day */}
            <div className="px-4 py-3">
              <TravelDayToggle
                value={fliesToAppointmentsLoaded.current ? fliesToAppointments : null}
                onChange={handleTravelChange}
                saved={travelSaved}
              />
              {travelSaveError && (
                <p className="text-xs mt-1" style={{ color: "#dc2626" }}>{travelSaveError}</p>
              )}
            </div>
            <RowDivider />
            {/* Auto-derived program day */}
            {foodProgress.size > 0 && (() => {
              const globalPos = getGlobalPosition(foodProgress)
              const positions = [...foodProgress.values()]
              const allInSync = positions.every(p => p.week === positions[0].week && p.day === positions[0].day)
              let drivingFood: string | null = null
              if (!allInSync) {
                let minIdx = Infinity
                for (const fp of foodProgress.values()) {
                  const idx = (fp.week - 1) * 7 + (fp.day - 1)
                  if (idx < minIdx) {
                    minIdx = idx
                    drivingFood = fp.foodName
                  }
                }
              }
              return (
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>Program day (auto)</p>
                    {!allInSync && (
                      <p className="text-xs mt-0.5" style={{ color: "var(--color-text-muted)" }}>
                        Based on {drivingFood} — your furthest-behind food
                      </p>
                    )}
                  </div>
                  <span className="text-sm font-semibold" style={{ color: "var(--color-text-primary)" }}>
                    Week {globalPos.week}, Day {globalPos.day}
                  </span>
                </div>
              )
            })()}
            <RowDivider />
            {/* Reaction Ramp */}
            {activeRamp ? (
              <>
                <Link href="/reaction-ramp" className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Edit Reaction Ramp</span>
                  <span style={{ color: "var(--color-text-muted)" }}>›</span>
                </Link>
                <RowDivider />
                {confirmingCancelRamp ? (
                  <div className="px-4 py-3 flex items-center gap-3">
                    <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Cancel ramp?</span>
                    <button className="text-sm font-medium ml-auto" style={{ color: "#dc2626" }} onClick={handleCancelRamp}>
                      Yes, cancel
                    </button>
                    <button className="text-sm" style={{ color: "var(--color-text-muted)" }} onClick={() => setConfirmingCancelRamp(false)}>
                      Never mind
                    </button>
                  </div>
                ) : (
                  <button className="w-full flex items-center px-4 py-3 text-left" onClick={() => setConfirmingCancelRamp(true)}>
                    <span className="text-sm" style={{ color: "#dc2626" }}>Cancel Reaction Ramp</span>
                  </button>
                )}
                {rampCancelError && (
                  <p className="px-4 pb-3 text-xs" style={{ color: "#dc2626" }}>{rampCancelError}</p>
                )}
              </>
            ) : (
              <Link href="/reaction-ramp" className="flex items-center justify-between px-4 py-3">
                <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Start Reaction Ramp</span>
                <span style={{ color: "var(--color-text-muted)" }}>›</span>
              </Link>
            )}
            <RowDivider />
            <FoodPositionStepper
              entries={[...foodProgress.values()]}
              onChange={saveFoodPosition}
              disabled={saving}
              badgeLabel="furthest behind"
              isBadged={foodName => {
                const fp = foodProgress.get(foodName)
                if (!fp) return false
                const positions = [...foodProgress.values()]
                const allInSync = positions.every(p => p.week === positions[0].week && p.day === positions[0].day)
                if (allInSync) return false
                const globalPos = getGlobalPosition(foodProgress)
                return fp.week === globalPos.week && fp.day === globalPos.day
              }}
            />
            {schedule && (
              <>
                <RowDivider />
                <div className="px-4 py-3">
                  <div className="flex items-center gap-2 mb-2">
                    <p className="text-sm" style={{ color: "var(--color-text-primary)" }}>Food groups</p>
                    {groupsSaved && (
                      <span className="text-xs" style={{ color: "#22c55e" }}>Saved</span>
                    )}
                  </div>
                  <GroupsManager
                    schedule={schedule}
                    groups={foodGroups}
                    onChange={handleGroupsChange}
                  />
                </div>
              </>
            )}
            <RowDivider />
            {/* Edit foods & doses */}
            <Link href="/edit-foods" className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Edit foods &amp; doses</span>
              <span style={{ color: "var(--color-text-muted)" }}>›</span>
            </Link>
            <RowDivider />
            {/* New food cycle */}
            <Link href="/new-cycle" className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>New food cycle</span>
              <span style={{ color: "var(--color-text-muted)" }}>›</span>
            </Link>
            <RowDivider />
            {/* Re-parse schedule */}
            <Link href="/re-parse" className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Re-parse schedule</span>
              <span style={{ color: "var(--color-text-muted)" }}>›</span>
            </Link>
          </div>
        </div>

        {/* Task 71 C: medications, every field and Delete; stored by Save. */}
        {schedule && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
              Medications
            </p>
            {medications.length > 0 ? (
              <MedicationRows
                medications={medications}
                onChange={setMedications}
                checkedTodayAt={i => keptRows[i] !== undefined && medCheckedToday(savedMeds[keptRows[i]], checkedToday)}
                onDelete={i => setKeptRows(rows => rows.filter((_, j) => j !== i))}
              />
            ) : (
              <p className="text-sm" style={{ color: "var(--color-text-secondary)" }}>No medications. Add one in Edit foods &amp; doses.</p>
            )}
          </div>
        )}

        {/* Notifications (non-native only) */}
        {!isNative() && (
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
              Notifications
            </p>
            <div
              className="bg-white rounded-xl overflow-hidden"
              style={{ border: "0.5px solid var(--color-primary-border)" }}
            >
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Morning reminder</span>
                <input
                  type="time"
                  value={morningReminder}
                  onChange={e => setMorningReminder(e.target.value)}
                  className="text-sm bg-transparent outline-none border-none text-right"
                  style={{ color: "var(--color-text-secondary)" }}
                />
              </div>
              <RowDivider />
              <div className="flex items-center justify-between px-4 py-3">
                <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Evening reminder</span>
                <input
                  type="time"
                  value={eveningReminder}
                  onChange={e => setEveningReminder(e.target.value)}
                  className="text-sm bg-transparent outline-none border-none text-right"
                  style={{ color: "var(--color-text-secondary)" }}
                />
              </div>
              <RowDivider />
              <div className="px-4 py-3">
                {pushAvailable ? (
                  <button
                    onClick={pushSubscribed ? handleUnsubscribe : handleSubscribe}
                    disabled={subscribing}
                    className="text-sm disabled:opacity-40"
                    style={{ color: pushSubscribed ? "#dc2626" : "var(--color-primary-mid)" }}
                  >
                    {pushSubscribed ? "Disable push notifications" : "Enable push notifications"}
                  </button>
                ) : !pushSupported ? (
                  <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                    Add to Home Screen to enable push notifications.
                  </p>
                ) : (
                  <p className="text-xs" style={{ color: "var(--color-text-muted)" }}>
                    Notifications not configured.
                  </p>
                )}
                <p className="text-xs mt-1" style={{ color: "var(--color-text-muted)" }}>
                  Timezone: {timezone}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Legal */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
            Legal
          </p>
          <div
            className="bg-white rounded-xl overflow-hidden"
            style={{ border: "0.5px solid var(--color-primary-border)" }}
          >
            <Link href="/privacy" className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Privacy policy</span>
              <span style={{ color: "var(--color-text-muted)" }}>›</span>
            </Link>
            <RowDivider />
            <Link href="/disclaimer" className="flex items-center justify-between px-4 py-3">
              <span className="text-sm" style={{ color: "var(--color-text-primary)" }}>Medical disclaimer</span>
              <span style={{ color: "var(--color-text-muted)" }}>›</span>
            </Link>
          </div>
        </div>

        {/* Account: last section, so Delete account is at the bottom of Settings (App Store 5.1.1(v)) */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide mb-2" style={{ color: "var(--color-text-secondary)" }}>
            Account
          </p>
          <div
            className="bg-white rounded-xl overflow-hidden"
            style={{ border: "0.5px solid var(--color-primary-border)" }}
          >
            <button
              onClick={handleSignOut}
              className="w-full flex items-center px-4 py-3 text-left"
            >
              <span className="text-sm font-medium" style={{ color: "#dc2626" }}>
                Sign out
              </span>
            </button>
            <RowDivider />
            <button
              onClick={() => { setDeleteError(null); setConfirmingDelete(true) }}
              className="w-full flex items-center px-4 py-3 text-left"
              style={{ minHeight: 44 }}
            >
              <span className="text-sm font-medium" style={{ color: "#dc2626" }}>
                Delete account
              </span>
            </button>
          </div>
          {deleteError && (
            <p className="text-sm mt-2" role="alert" style={{ color: "#dc2626" }}>{deleteError}</p>
          )}
        </div>

        {confirmingDelete && (
          <ConfirmSheet
            message="Delete your account?"
            detail="This permanently deletes your sign-in, your schedule, dosing history, positions, groups and photo. If you share this family with another account, only your own sign-in and profile are removed. The family's schedule, history, name and photo stay for them. This cannot be undone."
            confirmLabel="Delete account"
            cancelLabel="Keep account"
            busy={deleting}
            onConfirm={handleDeleteAccount}
            onCancel={() => setConfirmingDelete(false)}
          />
        )}

        {/* Version */}
        <p className="text-center text-xs" style={{ color: "var(--color-text-muted)" }}>
          Tip Pal v{APP_VERSION}
        </p>
      </div>
      {unsavedSheet}
      {checkedNoteSheet}
    </div>
  )
}
