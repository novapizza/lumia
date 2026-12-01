/** Release notes shared by the app and CI (2026-11-30). No imports:
 *  unit-tested, and imported by scripts/export-release-notes.ts.
 *
 *  The bundled notes are `src/whats-new.ts`. CI publishes the same list as
 *  `release-notes.json` next to the update feed (.github/workflows/
 *  release-notes.yml), so a note changed on master reaches installed apps
 *  without a release. Main fetches it (index.ts, `releaseNotes:get`), checks
 *  it here, and the renderer merges it with the bundled list (app-badges).
 *  The file is data only, shown as text, never run.
 *
 *  Format rule: apps from 3.0.3 on check the published file with their own
 *  copy of parseReleaseNotes, so the format may only gain optional fields.
 *  A new field or a new `kind` value is fine (older apps drop it); a
 *  changed field type or a new required field makes every older app reject
 *  the whole list and show its bundled notes. */

export interface ReleaseNote {
  /** Its icon: a new feature (default, sparkle), an improvement to
   *  something that was there (wand), a bug fix (bug), or
   *  maintenance with no visible change (wrench). */
  kind?: 'improve' | 'fix' | 'internal'
  title: string
  text?: string
  points?: string[]
}

export interface Release {
  version: string
  date: string // YYYY-MM-DD
  notes: ReleaseNote[]
}

const VERSION = /^\d+\.\d+\.\d+$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const KINDS = new Set(['improve', 'fix', 'internal'])

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseNote(v: unknown): ReleaseNote | null {
  if (!isObject(v) || typeof v.title !== 'string') return null
  const note: ReleaseNote = { title: v.title }
  if (v.kind !== undefined) {
    if (typeof v.kind !== 'string') return null
    // A kind this build doesn't know (added by a later version) shows as a
    // plain note, so older apps keep the remote list instead of rejecting
    // all of it (2026-11-30).
    if (KINDS.has(v.kind)) note.kind = v.kind as ReleaseNote['kind']
  }
  if (v.text !== undefined) {
    if (typeof v.text !== 'string') return null
    note.text = v.text
  }
  if (v.points !== undefined) {
    if (!Array.isArray(v.points) || !v.points.every(p => typeof p === 'string')) return null
    note.points = [...v.points]
  }
  // Same key order as the bundled entries, so a valid list round-trips.
  const { kind, title, text, points } = note
  return { ...(kind ? { kind } : {}), title, ...(text !== undefined ? { text } : {}), ...(points ? { points } : {}) }
}

/** The whole list checked, or null: one bad entry rejects all of it (never
 *  half a list). Only the known fields are kept. */
export function parseReleaseNotes(data: unknown): Release[] | null {
  if (!Array.isArray(data)) return null
  const out: Release[] = []
  for (const r of data) {
    if (!isObject(r) || typeof r.version !== 'string' || !VERSION.test(r.version)) return null
    if (typeof r.date !== 'string' || !DATE.test(r.date) || !Array.isArray(r.notes)) return null
    const notes: ReleaseNote[] = []
    for (const n of r.notes) {
      const note = parseNote(n)
      if (!note) return null
      notes.push(note)
    }
    out.push({ version: r.version, date: r.date, notes })
  }
  return out
}

/** Negative, 0 or positive, by number: 3.0.10 is after 3.0.9. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number)
  const pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** The bundled notes with the remote ones laid over them: a remote entry
 *  replaces the bundled one of its version, bundled-only versions stay,
 *  nothing newer than the installed version shows (a note merged before
 *  its release), newest first. While the installed version isn't known
 *  yet, nothing newer than the bundle's newest shows. */
export function mergeReleaseNotes(bundled: readonly Release[], remote: readonly Release[] | null, installed: string): Release[] {
  const cap = installed || bundled.reduce((max, r) => (compareVersions(r.version, max) > 0 ? r.version : max), '0.0.0')
  const byVersion = new Map<string, Release>()
  for (const r of bundled) byVersion.set(r.version, r)
  for (const r of remote ?? []) byVersion.set(r.version, r)
  return [...byVersion.values()]
    .filter(r => compareVersions(r.version, cap) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version))
}

/** The update server's base address from the packaged app's
 *  app-update.yml (`url:`), https only, without a trailing slash. */
export function feedUrlFromAppUpdateYml(text: string): string | null {
  const m = /^url:\s*(\S+)\s*$/m.exec(text)
  if (!m || !m[1].startsWith('https://')) return null
  return m[1].replace(/\/+$/, '')
}
