// D3: parse rate limit, per user. Pure decision so it can be tested; the route
// reads the user's recent parse_events times and records one when allowed.
export const PARSE_LIMITS = { perHour: 10, perDay: 30 } as const

export function parseAllowed(recent: string[], now: Date): boolean {
  const t = now.getTime()
  const times = recent.map(r => Date.parse(r)).filter(n => !isNaN(n))
  const lastHour = times.filter(x => t - x < 60 * 60 * 1000).length
  const lastDay = times.filter(x => t - x < 24 * 60 * 60 * 1000).length
  return lastHour < PARSE_LIMITS.perHour && lastDay < PARSE_LIMITS.perDay
}
