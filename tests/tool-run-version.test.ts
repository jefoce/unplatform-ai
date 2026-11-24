import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as ToolsModule from '@/server/repos/tools'
import type * as MattingRunModule from '@/server/tools/matting/run'
import type * as UpscaleRunModule from '@/server/tools/upscale/run'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `tool-run-version-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT
const PREVIOUS_UPSCALE_MOCK = process.env.UPSCALE_MOCK
const PREVIOUS_MATTING_MOCK = process.env.MATTING_MOCK

process.env.STORAGE_ROOT = ROOT
process.env.UPSCALE_MOCK = '1'
process.env.MATTING_MOCK = '1'

let fixtures: typeof FixturesModule
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let upscaleRun: typeof UpscaleRunModule
let mattingRun: typeof MattingRunModule

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  upscaleRun = await import('@/server/tools/upscale/run')
  mattingRun = await import('@/server/tools/matting/run')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  process.env.UPSCALE_MOCK = PREVIOUS_UPSCALE_MOCK
  process.env.MATTING_MOCK = PREVIOUS_MATTING_MOCK

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('tools read the selected version', () => {
  it('upscales the selected version and parents the result to it', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: upscaled.id,
      inputs: { scale: 2 },
    })

    await tools.saveTool(record)
    const outputs = await upscaleRun.runUpscaleTool({ id: record.id })
    const stack = await stacks.readEditStack(card.recordId)
    const result = stack?.versions.at(-1)

    expect(outputs[0]?.width).toBe(480)
    expect(outputs[0]?.height).toBe(320)
    expect(result?.parentId).toBe(upscaled.id)
    expect(result?.width).toBe(480)
  })

  it('removes the background of the 4x upscaled version', async () => {
    const { card, upscaled } = await fixtures.createThreeVersionStack(ROOT)

    const record = fixtures.toolRecord({
      card,
      role: 'remove_background',
      fromVersionId: upscaled.id,
      inputs: { edge: 'soft' },
    })

    await tools.saveTool(record)
    const outputs = await mattingRun.runRemoveBackgroundTool({ id: record.id })
    const stack = await stacks.readEditStack(card.recordId)
    const result = stack?.versions.at(-1)

    expect(outputs[0]?.width).toBe(240)
    expect(outputs[0]?.height).toBe(160)
    expect(result?.parentId).toBe(upscaled.id)
    expect(isNil(result)).toBe(false)
  })
})
