import { describe, it, expect } from "vitest"
import type { SupabaseClient } from "@supabase/supabase-js"
import { deleteAccountData } from "./server/deleteAccount"

// In-memory stand-in for the service-role client. Cascades copy production
// (read-only check, 2026-12-08): every family table cascades from families;
// push_subscriptions and parse_events also cascade from auth.users; profiles has
// NO foreign key to auth.users, so deleting a sign-in leaves its profile behind.
type Row = Record<string, unknown>
const FAMILY_TABLES = ["profiles", "schedules", "dose_state", "dose_log", "treatment_food_progress", "push_subscriptions"]

function fakeDb() {
  const t: Record<string, Row[]> = {
    families: [{ id: "fam" }],
    profiles: [
      { id: "u1", family_id: "fam", display_name: "Parent A", reminder_time: "08:00" },
      { id: "u2", family_id: "fam", display_name: "Parent B", reminder_time: "19:00" },
    ],
    schedules: [{ family_id: "fam" }],
    dose_state: [{ family_id: "fam" }],
    dose_log: [{ family_id: "fam", date: "2026-12-01" }],
    treatment_food_progress: [{ family_id: "fam", food_name: "Walnut" }],
    push_subscriptions: [
      { user_id: "u1", family_id: "fam", endpoint: "e1" },
      { user_id: "u1", family_id: "fam", endpoint: "e1b" },
      { user_id: "u2", family_id: "fam", endpoint: "e2" },
    ],
    parse_events: [{ user_id: "u1" }, { user_id: "u2" }],
  }
  const authUsers = new Set(["u1", "u2"])
  const photos: Record<string, string[]> = { fam: ["photo.jpg"] }

  function del(table: string, col: string, val: unknown) {
    const gone = (t[table] ?? []).filter(r => r[col] === val)
    t[table] = (t[table] ?? []).filter(r => r[col] !== val)
    if (table === "families") for (const g of gone) for (const ft of FAMILY_TABLES) t[ft] = t[ft].filter(r => r.family_id !== g.id)
  }

  const client = {
    from(table: string) {
      return {
        select(_cols: string, opts?: { count?: string; head?: boolean }) {
          return {
            eq(col: string, val: unknown) {
              const rows = (t[table] ?? []).filter(r => r[col] === val)
              if (opts?.head) return Promise.resolve({ count: rows.length, error: null })
              return { maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }) }
            },
          }
        },
        delete() {
          return { eq: (col: string, val: unknown) => { del(table, col, val); return Promise.resolve({ error: null }) } }
        },
      }
    },
    storage: {
      from: () => ({
        list: (dir: string) => Promise.resolve({ data: (photos[dir] ?? []).map(name => ({ name })), error: null }),
        remove: (paths: string[]) => {
          for (const p of paths) { const [dir, name] = p.split("/"); photos[dir] = (photos[dir] ?? []).filter(n => n !== name) }
          return Promise.resolve({ error: null })
        },
      }),
    },
    auth: {
      admin: {
        deleteUser: (id: string) => {
          authUsers.delete(id)
          t.push_subscriptions = t.push_subscriptions.filter(r => r.user_id !== id)
          t.parse_events = t.parse_events.filter(r => r.user_id !== id)
          // profiles: no foreign key to auth.users, nothing happens here.
          return Promise.resolve({ error: null })
        },
      },
    },
  }
  return { t, authUsers, photos, admin: client as unknown as SupabaseClient }
}

describe("delete account: one member of a two-member family", () => {
  it("removes their profile, push subscriptions and sign-in; the other member and the family stay", async () => {
    const db = fakeDb()
    expect(await deleteAccountData(db.admin, "u1")).toEqual({ ok: true, familyDeleted: false })
    // 1. their own profile row is gone (display name, reminder settings, family link)
    expect(db.t.profiles.find(r => r.id === "u1")).toBeUndefined()
    // 2. their push subscriptions are gone
    expect(db.t.push_subscriptions.filter(r => r.user_id === "u1")).toEqual([])
    expect(db.authUsers.has("u1")).toBe(false)
    expect(db.t.parse_events.filter(r => r.user_id === "u1")).toEqual([])
    // 3. the other member and the family's data are untouched
    expect(db.t.profiles).toEqual([{ id: "u2", family_id: "fam", display_name: "Parent B", reminder_time: "19:00" }])
    expect(db.t.push_subscriptions).toEqual([{ user_id: "u2", family_id: "fam", endpoint: "e2" }])
    expect(db.authUsers.has("u2")).toBe(true)
    expect(db.t.families).toHaveLength(1)
    for (const ft of ["schedules", "dose_state", "dose_log", "treatment_food_progress"]) expect(db.t[ft], ft).toHaveLength(1)
    expect(db.photos.fam).toEqual(["photo.jpg"])
  })
})

describe("delete account: the last member", () => {
  it("wipes the family, all its data and the photo", async () => {
    const db = fakeDb()
    await deleteAccountData(db.admin, "u1")
    expect(await deleteAccountData(db.admin, "u2")).toEqual({ ok: true, familyDeleted: true })
    expect(db.t.families).toEqual([])
    for (const ft of FAMILY_TABLES) expect(db.t[ft], ft).toEqual([])
    expect(db.t.parse_events).toEqual([])
    expect(db.photos.fam).toEqual([])
    expect(db.authUsers.size).toBe(0)
  })
  it("a sole member's deletion wipes everything at once", async () => {
    const db = fakeDb()
    db.t.profiles = db.t.profiles.filter(r => r.id === "u1")
    expect(await deleteAccountData(db.admin, "u1")).toEqual({ ok: true, familyDeleted: true })
    expect(db.t.families).toEqual([])
    expect(db.photos.fam).toEqual([])
  })
})
