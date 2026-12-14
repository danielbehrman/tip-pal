// Task 57: where the sign-up confirmation email lands (web; on iPhone it opens in
// Safari). Static: it does not create the Supabase client, so it never signs this
// browser in from the link. Task 60: an expired or used link shows the expired
// message instead (components/EmailConfirmedMessage.tsx reads the URL).
import Link from "next/link"
import EmailConfirmedMessage from "@/components/EmailConfirmedMessage"

export const metadata = {
  title: "Email confirmed — Tip Pal",
}

export default function EmailConfirmedPage() {
  return (
    <main className="flex flex-col min-h-[100dvh] px-6 gap-4" style={{ background: "var(--color-bg)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 3rem)", paddingBottom: "2.5rem" }}>
      <EmailConfirmedMessage />
      <Link
        href="/login"
        className="w-full py-4 rounded-xl text-base font-semibold text-white text-center"
        style={{ background: "var(--color-primary-mid)", minHeight: 44 }}
      >
        Go to sign in
      </Link>
    </main>
  )
}
