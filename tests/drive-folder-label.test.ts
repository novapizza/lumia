import { test } from 'node:test'
import assert from 'node:assert/strict'
import { driveFolderLabel } from '../src/lib/drive-folder-label.ts'

test('a successful lookup wins (the folder was renamed in Drive)', () => {
  assert.equal(driveFolderLabel('1rG0', 'Lumia', 'Lumia renamed'), 'Lumia renamed')
})

test('a failed lookup (HTTP 404 under drive.file) falls back to the name the picker gave', () => {
  assert.equal(driveFolderLabel('1rG0', 'Lumia', null), 'Lumia')
})

test('the stored name shows while the lookup is still out', () => {
  assert.equal(driveFolderLabel('1rG0', 'Lumia', undefined), 'Lumia')
})

test('a folder picked before names were kept shows its id', () => {
  assert.equal(driveFolderLabel('1rG0', '', null), '1rG0')
})
