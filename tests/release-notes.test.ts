import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RELEASES } from '../src/whats-new.ts'
import {
  parseReleaseNotes,
  mergeReleaseNotes,
  compareVersions,
  feedUrlFromAppUpdateYml,
  type Release,
} from '../shared/release-notes.ts'

const rel = (version: string, title = `Notes ${version}`): Release => ({ version, date: '2026-11-30', notes: [{ title }] })

test('the bundled release notes pass the check unchanged', () => {
  assert.deepEqual(parseReleaseNotes(JSON.parse(JSON.stringify(RELEASES))), RELEASES)
})

test('anything that is not a list of releases is rejected', () => {
  assert.equal(parseReleaseNotes(null), null)
  assert.equal(parseReleaseNotes({}), null)
  assert.equal(parseReleaseNotes('x'), null)
})

test('one bad entry rejects the whole list, never half a list', () => {
  const good = rel('3.0.1')
  const bad: unknown[] = [
    { ...good, version: '3.0' },
    { ...good, date: '30.11.2026' },
    { ...good, notes: [{ title: 5 }] },
    { ...good, notes: [{ title: 'a', points: ['a', 1] }] },
    { ...good, notes: [{ title: 'a', kind: 5 }] },
    { ...good, notes: [{ title: 'a', text: 3 }] },
    { version: '3.0.1', date: '2026-11-30' },
  ]
  for (const b of bad) assert.equal(parseReleaseNotes([good, b]), null, JSON.stringify(b))
})

test('an unknown kind from a newer format shows as a plain note, not a rejected list', () => {
  // A later version may add a kind; older apps must keep showing the notes.
  assert.deepEqual(parseReleaseNotes([{ version: '3.0.4', date: '2026-12-01', notes: [{ title: 'a', kind: 'security' }] }]),
    [{ version: '3.0.4', date: '2026-12-01', notes: [{ title: 'a' }] }])
})

test('unknown fields are dropped', () => {
  const parsed = parseReleaseNotes([{ version: '3.0.1', date: '2026-11-30', extra: 1, notes: [{ title: 'a', html: '<b>x</b>', kind: 'fix' }] }])
  assert.deepEqual(parsed, [{ version: '3.0.1', date: '2026-11-30', notes: [{ title: 'a', kind: 'fix' }] }])
})

test('versions compare by number, not as text', () => {
  assert.ok(compareVersions('3.0.10', '3.0.9') > 0)
  assert.equal(compareVersions('3.0.2', '3.0.2'), 0)
  assert.ok(compareVersions('2.6.6', '3.0.0') < 0)
})

test('remote notes replace bundled ones of the same version', () => {
  const merged = mergeReleaseNotes([rel('3.0.2'), rel('3.0.1', 'old')], [rel('3.0.1', 'new')], '3.0.2')
  assert.deepEqual(merged.map(r => [r.version, r.notes[0].title]), [['3.0.2', 'Notes 3.0.2'], ['3.0.1', 'new']])
})

test('versions only in the bundle stay', () => {
  const merged = mergeReleaseNotes([rel('3.0.2'), rel('2.6.6')], [rel('3.0.2', 'new')], '3.0.2')
  assert.deepEqual(merged.map(r => r.version), ['3.0.2', '2.6.6'])
})

test('versions newer than the installed one never show', () => {
  const merged = mergeReleaseNotes([rel('3.0.2')], [rel('3.0.3'), rel('3.0.2')], '3.0.2')
  assert.deepEqual(merged.map(r => r.version), ['3.0.2'])
})

test('the result is newest first', () => {
  const merged = mergeReleaseNotes([rel('2.6.6'), rel('3.0.2')], [rel('3.0.1'), rel('3.0.10')], '3.0.10')
  assert.deepEqual(merged.map(r => r.version), ['3.0.10', '3.0.2', '3.0.1', '2.6.6'])
})

test('without remote notes the bundle shows, capped at the installed version', () => {
  assert.deepEqual(mergeReleaseNotes([rel('3.0.2'), rel('3.0.1')], null, '3.0.1').map(r => r.version), ['3.0.1'])
})

test('before the installed version is known, nothing newer than the bundle shows', () => {
  const merged = mergeReleaseNotes([rel('3.0.2'), rel('3.0.1')], [rel('3.0.3'), rel('3.0.1', 'new')], '')
  assert.deepEqual(merged.map(r => [r.version, r.notes[0].title]), [['3.0.2', 'Notes 3.0.2'], ['3.0.1', 'new']])
})

test('the update server address comes from app-update.yml', () => {
  assert.equal(feedUrlFromAppUpdateYml('provider: generic\nurl: https://release.lumia.asia/\nupdaterCacheDirName: lumia-updater\n'), 'https://release.lumia.asia')
  assert.equal(feedUrlFromAppUpdateYml('provider: generic\n'), null)
  assert.equal(feedUrlFromAppUpdateYml('url: http://release.lumia.asia\n'), null)
})
