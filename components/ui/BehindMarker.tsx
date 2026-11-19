// Decision 14: the only dark-filled element on a weekly row, so it reads by
// brightness in grayscale. The text label carries the meaning; the icon is decoration.
export default function BehindMarker({ text }: { text: string }) {
  return (
    <p
      className="inline-flex items-center gap-1 font-semibold"
      style={{
        fontSize: 11,
        marginTop: 4,
        padding: "2px 8px",
        borderRadius: 999,
        background: "var(--color-text-primary)",
        color: "#fff",
      }}
    >
      <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true">
        <path d="M6 1L11.5 11H0.5L6 1Z" fill="#fff" />
        <rect x="5.35" y="4.3" width="1.3" height="3.6" fill="var(--color-text-primary)" />
        <rect x="5.35" y="8.6" width="1.3" height="1.3" fill="var(--color-text-primary)" />
      </svg>
      {text}
    </p>
  )
}
