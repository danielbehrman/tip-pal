"use client"

import FoodCard from "./ui/FoodCard"
import CheckCircle from "./ui/CheckCircle"
import Badge from "./ui/Badge"
import BehindMarker from "./ui/BehindMarker"

interface FoodItemProps {
  name: string
  dose: number | string
  unit: string
  prepNote: string | null
  capped: boolean
  session: "morning" | "evening" | "med"
  isWeekly?: boolean
  isContinuing?: boolean
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  weekBadge?: string
  lockedHint?: string
  infoNote?: string
  givenTag?: string
  /** Tint for "at target this week". Defaults to having a givenTag. */
  given?: boolean
  /** "2 of 3 this week" or "2 this week". */
  counter?: string
  /** Behind-marker text. Today tab only. */
  behind?: string
}

export default function FoodItem({
  name,
  dose,
  unit,
  prepNote,
  capped,
  session,
  isWeekly = false,
  isContinuing = false,
  checked,
  onChange,
  disabled = false,
  weekBadge,
  lockedHint,
  infoNote,
  givenTag,
  given,
  counter,
  behind,
}: FoodItemProps) {
  return (
    <FoodCard checked={checked} session={session} given={given ?? !!givenTag}>
      <div className="flex items-center gap-3">
        <CheckCircle
          checked={checked}
          session={session}
          onClick={() => !disabled && onChange(!checked)}
          disabled={disabled}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className="font-medium"
              style={{
                fontSize: 15,
                color: checked ? "var(--color-text-muted)" : "var(--color-text-primary)",
                textDecoration: checked ? "line-through" : "none",
              }}
            >
              {name}
            </span>
            {capped && <Badge variant="capped" />}
            {isWeekly && (
              <span
                className="font-semibold"
                style={{ fontSize: 9, background: "#e6f4f1", color: "#2a7a6b", padding: "2px 6px", borderRadius: 4 }}
              >
                Non-daily
              </span>
            )}
            {weekBadge && <Badge variant="week" label={weekBadge} />}
            {isContinuing && (
              <span className="italic" style={{ fontSize: 9, color: "var(--color-text-muted)" }}>
                Final dose
              </span>
            )}
          </div>
          <p style={{ fontSize: 13, color: "var(--color-text-secondary)", marginTop: 1 }}>
            {dose} {unit}
            {prepNote ? ` · ${prepNote}` : ""}
          </p>
          {(givenTag || counter) && (
            <p style={{ fontSize: 11, fontWeight: 600, color: "var(--color-primary-mid)", marginTop: 2 }}>
              {givenTag ? `✓ ${givenTag}` : ""}
              {givenTag && counter ? " · " : ""}
              {counter ?? ""}
            </p>
          )}
          {behind && <BehindMarker text={behind} />}
          {lockedHint && (
            <p style={{ fontSize: 11, color: "var(--color-primary-mid)", marginTop: 2 }}>
              {lockedHint}
            </p>
          )}
          {infoNote && !lockedHint && (
            <p style={{ fontSize: 11, color: "var(--color-text-muted)", fontStyle: "italic", marginTop: 2 }}>
              {infoNote}
            </p>
          )}
        </div>
      </div>
    </FoodCard>
  )
}
