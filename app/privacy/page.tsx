import Link from "next/link"
import { PRIVACY_EFFECTIVE, PRIVACY_SECTIONS, PRIVACY_TITLE, Block } from "@/lib/privacyPolicy"

export const metadata = {
  title: "Privacy Policy — Tip Pal",
}

function renderBlock(block: Block, key: number) {
  switch (block.kind) {
    case "p":
      return <p key={key} className="text-sm leading-relaxed mb-3" style={{ color: "var(--color-text-primary)" }}>{block.text}</p>
    case "ul":
      return (
        <ul key={key} className="text-sm leading-relaxed list-disc pl-5 mb-3 space-y-1" style={{ color: "var(--color-text-primary)" }}>
          {block.items.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )
    case "ol":
      return (
        <ol key={key} className="text-sm leading-relaxed list-decimal pl-5 mb-3 space-y-1" style={{ color: "var(--color-text-primary)" }}>
          {block.items.map((t, i) => <li key={i}>{t}</li>)}
        </ol>
      )
    case "table":
      // Stacked rows rather than a wide table, so nothing scrolls sideways on a phone.
      return (
        <div key={key} className="mb-3 flex flex-col gap-2">
          {block.rows.map((row, ri) => (
            <dl key={ri} className="bg-white rounded-xl px-4 py-3 text-sm" style={{ border: "0.5px solid var(--color-primary-border)" }}>
              {row.map((cell, ci) => (
                <div key={ci} className={ci > 0 ? "mt-1" : ""}>
                  <dt className="text-xs font-semibold" style={{ color: "var(--color-text-secondary)" }}>{block.head[ci]}</dt>
                  <dd style={{ color: "var(--color-text-primary)" }}>{cell}</dd>
                </div>
              ))}
            </dl>
          ))}
        </div>
      )
  }
}

export default function PrivacyPage() {
  return (
    <main className="max-w-lg mx-auto px-4 pb-10" style={{ background: "var(--color-bg)", paddingTop: "calc(env(safe-area-inset-top, 0px) + 2rem)" }}>
      <h1 className="text-2xl font-bold mb-1" style={{ color: "var(--color-text-primary)" }}>{PRIVACY_TITLE}</h1>
      <p className="text-sm mb-6" style={{ color: "var(--color-text-secondary)" }}>Effective: {PRIVACY_EFFECTIVE}</p>

      {PRIVACY_SECTIONS.map((section, si) => (
        <section key={si} className="mb-6">
          {section.heading && (
            <h2 className="text-base font-semibold mb-2" style={{ color: "var(--color-text-primary)" }}>{section.heading}</h2>
          )}
          {section.blocks.map(renderBlock)}
        </section>
      ))}

      <Link href="/disclaimer" className="text-sm underline block mb-2" style={{ color: "var(--color-text-secondary)", minHeight: 44 }}>
        Medical disclaimer
      </Link>
      <Link href="/" className="text-sm underline block" style={{ color: "var(--color-text-secondary)", minHeight: 44 }}>
        ← Back to app
      </Link>
    </main>
  )
}
