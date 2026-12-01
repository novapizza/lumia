// Writes src/whats-new.ts's RELEASES as JSON for the update server
// (2026-11-30), checked with the app's own parseReleaseNotes first: a list
// the app would reject is never published. Run by
// .github/workflows/release-notes.yml:
//   node --experimental-strip-types scripts/export-release-notes.ts <out.json>
import { writeFileSync } from 'node:fs'
import { RELEASES } from '../src/whats-new.ts'
import { parseReleaseNotes } from '../shared/release-notes.ts'

const out = process.argv[2]
if (!out) {
  console.error('usage: export-release-notes.ts <out.json>')
  process.exit(1)
}
const parsed = parseReleaseNotes(JSON.parse(JSON.stringify(RELEASES)))
if (!parsed) {
  console.error('src/whats-new.ts has an entry the app would reject (see parseReleaseNotes in shared/release-notes.ts); nothing written')
  process.exit(1)
}
writeFileSync(out, JSON.stringify(parsed))
console.log(`release notes: ${parsed.length} releases, newest ${parsed[0]?.version ?? 'none'} -> ${out}`)
