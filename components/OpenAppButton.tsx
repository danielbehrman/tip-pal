// Task 67: "Open Tip Pal", the primary button on /email-confirmed (confirmed state)
// and /reset-password (success state). A plain link to the app's URL scheme, with
// no query string, hash or token. Relative imports so pages can be rendered in tests.
import { APP_OPEN_URL, OPEN_APP_LABEL } from "../lib/appUrl"

export default function OpenAppButton() {
  return (
    <a
      href={APP_OPEN_URL}
      className="w-full py-4 rounded-xl text-base font-semibold text-white text-center"
      style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
    >
      {OPEN_APP_LABEL}
    </a>
  )
}
