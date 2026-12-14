// The production web address. Auth emails (password reset, sign-up confirmation)
// must always link here: in the native app window.location.origin is
// capacitor://localhost, which Mail and Safari cannot open. The native build sets
// NEXT_PUBLIC_API_BASE_URL to this same address (scripts/build-native.js).
export const PRODUCTION_WEB_URL = "https://tippal.behrman.dev"

export const RESET_PASSWORD_PATH = "/reset-password"
export const EMAIL_CONFIRMED_PATH = "/email-confirmed"

/** The address an auth email links to. The same on native and on web, never window.location.origin. */
export function authRedirectUrl(path: string): string {
  return `${PRODUCTION_WEB_URL}${path}`
}
