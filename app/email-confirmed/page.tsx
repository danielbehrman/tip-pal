// Task 57: where the sign-up confirmation email lands (web; on iPhone it opens in
// Safari). Static: it does not create the Supabase client, so it never signs this
// browser in from the link. Task 60: an expired or used link shows the expired
// message instead (components/EmailConfirmedMessage.tsx reads the URL).
import EmailConfirmedMessage from "@/components/EmailConfirmedMessage"

export const metadata = {
  title: "Email confirmed — Tip Pal",
}

export default function EmailConfirmedPage() {
  return (
    <main className="flex flex-col min-h-[100dvh] px-6 gap-4" style={{ background: "var(--color-bg)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 3rem)", paddingBottom: "2.5rem" }}>
      {/* Task 68: the message and its buttons ("Go to sign in" in every state). */}
      <EmailConfirmedMessage />
    </main>
  )
}
