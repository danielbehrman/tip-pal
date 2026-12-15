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

// Task 67: opens the iOS app (CFBundleURLTypes "tippal" in ios/App/App/Info.plist).
// Never carries a query string, hash or token: it only brings the app forward.
export const APP_OPEN_URL = "tippal://signin"
export const OPEN_APP_LABEL = "Open Tip Pal"

/** iPhone, iPad or iPod. iPadOS reports a Mac user agent, so a touch "Mac" counts as an iPad. */
export function isAppleMobileDevice(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1
}
