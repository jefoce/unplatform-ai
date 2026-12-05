import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as RegistryModule from '@/server/jobs/tool-registry'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `cf-tools-temp-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let runLocalTool: typeof RunLocalModule.runLocalTool
let tools: typeof ToolsModule
let registry: typeof RegistryModule
let fixtures: typeof FixturesModule
let tmpRoot: string

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  fixtures = await import('./helpers/edit-version-fixtures')
  tools = await import('@/server/repos/tools')
  registry = await import('@/server/jobs/tool-registry')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  tmpRoot = (await import('@/server/paths')).STORAGE_TMP_DIR
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('runLocalTool temp dir', () => {
  it('removes the source record scratch dir after a completed run', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 40, height: 20 })

    const record = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: null,
      inputs: { scale: 2 },
    })

    const scratch = path.join(tmpRoot, card.recordId)
    const original = registry.LOCAL_TOOL_RUNNERS.upscale

    await tools.saveTool(record)

    registry.LOCAL_TOOL_RUNNERS.upscale = async () => {
      const file = path.join(scratch, 'result.png')

      await fs.copyFile(path.join(ROOT, 'images', `${card.recordId}-0.png`), file)

      return [{ file, kind: 'image', width: 80, height: 40 }]
    }

    try {
      await runLocalTool(record.id, new AbortController().signal)
    } finally {
      registry.LOCAL_TOOL_RUNNERS.upscale = original
    }

    const saved = await tools.getTool(record.id)

    expect(saved?.status).toBe('completed')

    const hasScratch = await fs
      .stat(scratch)
      .then(() => {
        return true
      })
      .catch(() => {
        return false
      })

    expect(hasScratch).toBe(false)
  })
})
