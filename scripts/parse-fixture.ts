// Runs the fake real-layout export through the on-device filter and then the real
// parse path (lib/server/parseCore.ts: strip, Claude call, rebuild). Touches no
// database. Needs ANTHROPIC_API_KEY in the environment; the text sent is invented.
//
// Run: set -a; . ./.env.local; set +a; npx tsx scripts/parse-fixture.ts
import { filterPlanText } from "../lib/planFilter"
import { parseScheduleText } from "../lib/server/parseCore"
import { FAKE_CLINIC_EXPORT } from "../lib/fixtures/clinicExport"

async function main() {
  const key = process.env.ANTHROPIC_API_KEY
  if (!key) { console.error("ANTHROPIC_API_KEY is not set"); process.exit(1) }
  const filtered = filterPlanText(FAKE_CLINIC_EXPORT, { knownNames: [] })
  if (!filtered.ok) { console.error("filter found no sections"); process.exit(1) }
  const result = await parseScheduleText(filtered.text, key)
  console.log(JSON.stringify(result, null, 2))
}
main()
