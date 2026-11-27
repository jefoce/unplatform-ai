import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { refVersionId } from '@/core/schemas/reference'
import type * as SourceModule from '@/server/tools/source'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `ref-version-${process.pid}-${Date.now()}`)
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

describe('refVersionId', () => {
  it('prefers versionId and falls back to refVersionId', () => {
    expect(refVersionId({ versionId: 'a', refVersionId: 'b' })).toBe('a')
    expect(refVersionId({ refVersionId: 'b' })).toBe('b')
    expect(refVersionId({})).toBeNull()
  })
})

describe('resolveRefVersion', () => {
  it('resolves the pinned version and the cover without one', async () => {
    const { card, upscaled, removed } = await fixtures.createThreeVersionStack(ROOT)

    const pinned = await source.resolveRefVersion({
      ref: { id: card.recordId, versionId: upscaled.id },
      kind: 'image',
    })

    expect(pinned.parentVersionId).toBe(upscaled.id)

    const cover = await source.resolveRefVersion({
      ref: { id: card.recordId },
      kind: 'image',
    })

    expect(cover.parentVersionId).toBe(removed.id)
  })
})
