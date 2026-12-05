// D4, D5: photos live in the private "avatars" bucket at "<familyId>/avatar.<ext>".
// families.child_photo_url holds that path. Rows saved before build 6 hold a full
// public URL; avatarPathFromStored reads the path out of it, so no row is rewritten.
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"]
export const MAX_AVATAR_BYTES = 8 * 1024 * 1024

const EXT: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic", "image/heif": "heic", "image/webp": "webp",
}

export function avatarPathFor(familyId: string, contentType: string): string {
  return `${familyId}/avatar.${EXT[contentType] ?? "jpg"}`
}

export function avatarPathFromStored(stored: string | null | undefined): string | null {
  const v = (stored ?? "").trim()
  if (!v) return null
  const marker = "/avatars/"
  const i = v.indexOf(marker)
  const path = i >= 0 ? v.slice(i + marker.length) : v
  const clean = decodeURIComponent(path.split("?")[0])
  return /^[0-9a-f-]{36}\/[\w.-]+$/i.test(clean) ? clean : null
}
