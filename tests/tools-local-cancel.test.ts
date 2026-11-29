import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type * as RegistryModule from '@/server/jobs/tool-registry'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as ToolsModule from '@/server/repos/tools'

import type * as FixturesModule from './helpers/edit-version-fixtures'

const ROOT = path.join(os.tmpdir(), `cf-tools-cancel-${process.pid}-${Date.now()}`)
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

describe('runLocalTool cancel', () => {
  it('cancels a run mid-way and drops its scratch dir', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 40, height: 20 })

    const record = fixtures.toolRecord({
      card,
      role: 'upscale',
      fromVersionId: null,
      inputs: { scale: 2 },
    })

    const toolId = record.id
    const controller = new AbortController()
    const scratch = path.join(tmpRoot, card.recordId)
    let markStarted: (() => void) | undefined

    const started = new Promise<void>((resolve) => {
      markStarted = resolve
    })

    await tools.saveTool(record)
    await fs.mkdir(scratch, { recursive: true })
    await fs.writeFile(path.join(scratch, 'tile.bin'), 'partial')

    const original = registry.LOCAL_TOOL_RUNNERS.upscale

    registry.LOCAL_TOOL_RUNNERS.upscale = ({ signal }) => {
      markStarted?.()

      return new Promise((_resolve, reject) => {
        signal?.addEventListener(
          'abort',
          () => {
            reject(new Error('aborted'))
          },
          { once: true },
        )
      })
    }

    try {
      const pending = runLocalTool(toolId, controller.signal)

      await started
      controller.abort()
      await pending
    } finally {
      registry.LOCAL_TOOL_RUNNERS.upscale = original
    }

    const saved = await tools.getTool(toolId)

    expect(saved?.status).toBe('cancelled')
    expect(saved?.outputs).toEqual([])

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
