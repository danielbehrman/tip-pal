import { NextRequest, NextResponse } from "next/server"

// The iOS app calls the API from these origins. Authorization must be allowed,
// because every route now needs the user's sign-in token.
const CAPACITOR_ORIGINS = new Set(["capacitor://localhost", "https://localhost"])

export function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin") ?? ""
  return CAPACITOR_ORIGINS.has(origin) ? { "Access-Control-Allow-Origin": origin, Vary: "Origin" } : {}
}

export function preflight(req: NextRequest): NextResponse {
  const origin = req.headers.get("origin") ?? ""
  if (!CAPACITOR_ORIGINS.has(origin)) return new NextResponse(null, { status: 204 })
  return new NextResponse(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      Vary: "Origin",
    },
  })
}
