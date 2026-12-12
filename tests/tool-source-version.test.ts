import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as SourceModule from '@/server/tools/source'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `tool-source-version-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let source: typeof SourceModule

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  source = await import('@/server/tools/source')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('resolveToolSource', () => {
  it('reads the selected upscaled version', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: upscaled.id,
      inputs: { edge: 'soft' },
    })

    const resolved = await source.resolveToolSource({
      record,
      kind: 'image',
      fromVersionId: upscaled.id,
    })

    expect(resolved.width).toBe(240)
    expect(resolved.height).toBe(160)
    expect(resolved.parentVersionId).toBe(upscaled.id)
    expect(path.basename(resolved.file)).toBe(path.basename(upscaled.file))
  })

  it('reads the stack cover when no version is selected', async () => {
    const { card, removed } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: null,
      inputs: { edge: 'soft' },
    })

    const resolved = await source.resolveToolSource({ record, kind: 'image', fromVersionId: null })

    expect(resolved.parentVersionId).toBe(removed.id)
    expect(resolved.width).toBe(240)
  })

  it('rejects a version that no longer exists', async () => {
    const { card } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: randomUUID(),
      inputs: { edge: 'soft' },
    })

    await expect(
      source.resolveToolSource({
        record,
        kind: 'image',
        fromVersionId: record.fromVersionId ?? null,
      }),
    ).rejects.toMatchObject({ status: 400, message: 'This version no longer exists.' })
  })

  it('falls back to the saved output without a stack', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 60, height: 40 })

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: null,
      inputs: { edge: 'soft' },
    })

    const resolved = await source.resolveToolSource({ record, kind: 'image', fromVersionId: null })

    expect(isNil(resolved.parentVersionId)).toBe(true)
    expect(resolved.width).toBe(60)
  })

  // A record can keep a stale selected version after its stack is gone.
  it('falls back to the saved output for a selected version without a stack', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 60, height: 40 })

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: randomUUID(),
      inputs: { edge: 'soft' },
    })

    const resolved = await source.resolveToolSource({
      record,
      kind: 'image',
      fromVersionId: record.fromVersionId ?? null,
    })

    expect(isNil(resolved.parentVersionId)).toBe(true)
    expect(resolved.width).toBe(60)
  })
})

describe('resolveSource', () => {
  // Segment and Clean up read the cover the card shows, even when the caller
  // still holds a run id or an output id instead of the composite version id.
  it('reads the stack cover for a stale selected id', async () => {
    const { card, removed } = await fixtures.createThreeVersionStack(ROOT)

    const resolved = await source.resolveSource({
      recordKind: 'image',
      recordId: card.recordId,
      outputId: randomUUID(),
    })

    expect(resolved.parentVersionId).toBe(removed.id)
    expect(resolved.width).toBe(240)
  })

  it('reads the original saved output by id when no stack exists', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 60, height: 40 })

    const resolved = await source.resolveSource({
      recordKind: 'image',
      recordId: card.recordId,
      outputId: card.outputId,
    })

    expect(isNil(resolved.parentVersionId)).toBe(true)
    expect(resolved.width).toBe(60)
  })
})

describe('resolveToolSource run id', () => {
  // A run id arrives as the selection when the client stack has not loaded yet.
  it('reads the version a selected run wrote', async () => {
    const { card, upscaleRun, runId } = await fixtures.createRunVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: runId,
      inputs: { edge: 'soft' },
    })

    const resolved = await source.resolveToolSource({
      record,
      kind: 'image',
      fromVersionId: runId,
    })

    expect(resolved.parentVersionId).toBe(upscaleRun.id)
    expect(resolved.width).toBe(120)
    expect(resolved.height).toBe(80)
  })
})
