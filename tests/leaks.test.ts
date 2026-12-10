import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as RunLocalModule from '@/server/jobs/tool-run-local'
import type * as PathsModule from '@/server/paths'
import type * as EditStacksModule from '@/server/repos/edit-stacks'
import type * as ToolsModule from '@/server/repos/tools'
import type * as ModelPoolModule from '@/server/tools/onnx/model-pool'

import type * as FixturesModule from './helpers/edit-version-fixtures'
import { LEAK_LIMITS, leakDelta, leakFailures } from './e2e/lib/leaks.mjs'

const ROOT = path.join(os.tmpdir(), `leaks-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

const MOCK_ENV = ['UPSCALE_MOCK', 'MATTING_MOCK', 'RESTORE_MOCK', 'BLUR_MOCK'] as const

const PREVIOUS_MOCKS = MOCK_ENV.map((name) => {
  return process.env[name]
})

process.env.STORAGE_ROOT = ROOT

let fixtures: typeof FixturesModule
let runLocalTool: typeof RunLocalModule.runLocalTool
let tools: typeof ToolsModule
let stacks: typeof EditStacksModule
let paths: typeof PathsModule
let modelPool: ModelPoolModule.ModelPool

interface RunCase {
  role: ToolRecord['role']
  inputs: ToolRecord['inputs']
}

const CASES: RunCase[] = [
  { role: 'upscale', inputs: { scale: 2 } },
  { role: 'remove_background', inputs: { edge: 'soft' } },
  { role: 'restore', inputs: { kind: 'faces' } },
  { role: 'blur_background', inputs: { strength: 50 } },
]

async function tempEntryCount(dir: string): Promise<number> {
  try {
    return (await fs.readdir(dir)).length
  } catch {
    return 0
  }
}

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  for (const name of MOCK_ENV) {
    process.env[name] = '1'
  }

  fixtures = await import('./helpers/edit-version-fixtures')
  runLocalTool = (await import('@/server/jobs/tool-run-local')).runLocalTool
  tools = await import('@/server/repos/tools')
  stacks = await import('@/server/repos/edit-stacks')
  paths = await import('@/server/paths')
  modelPool = (await import('@/server/tools/onnx/model-pool')).modelPool
})

afterAll(async () => {
  for (const [index, name] of MOCK_ENV.entries()) {
    const previous = PREVIOUS_MOCKS[index]

    if (previous === undefined) {
      delete process.env[name]
    } else {
      process.env[name] = previous
    }
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('a burst of tool runs returns to baseline', () => {
  it('leaves no temp dirs, child processes or stuck resources after 10 runs', async () => {
    const card = await fixtures.createCard({ root: ROOT, width: 96, height: 96 })
    const tmpBefore = await tempEntryCount(paths.STORAGE_TMP_DIR)
    const poolBefore = modelPool.stats()
    const resourcesBefore = process.getActiveResourcesInfo().length
    const runIds: string[] = []
    let resourcesMid = resourcesBefore

    for (let index = 0; index < 10; index += 1) {
      const item = CASES[index % CASES.length] as RunCase

      const tool = fixtures.toolRecord({
        card,
        role: item.role,
        fromVersionId: null,
        inputs: item.inputs,
      })

      runIds.push(tool.id)
      await tools.saveTool(tool)
      await runLocalTool(tool.id, new AbortController().signal)

      const saved = await tools.loadTool(tool.id)

      expect(saved?.status).toBe('completed')
      expect(await tempEntryCount(paths.STORAGE_TMP_DIR)).toBe(tmpBefore)

      if (index === 4) {
        resourcesMid = process.getActiveResourcesInfo().length
      }
    }

    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })

    const stack = await stacks.readEditStack(card.recordId)
    const tmpAfter = await tempEntryCount(paths.STORAGE_TMP_DIR)
    const poolAfter = modelPool.stats()
    const resourcesAfter = process.getActiveResourcesInfo().length

    expect(stack?.versions).toHaveLength(1 + runIds.length)
    expect(tmpAfter).toBe(tmpBefore)
    expect(poolAfter.loaded).toBeLessThanOrEqual(poolBefore.loaded + 1)
    expect(resourcesAfter).toBeLessThanOrEqual(resourcesMid + 1)

    console.info(
      '[leaks]',
      JSON.stringify({
        tmpBefore,
        tmpAfter,
        warmModels: poolAfter.loaded,
        pids: poolAfter.pids,
        resourcesBefore,
        resourcesMid,
        resourcesAfter,
      }),
    )

    await modelPool.close()

    const poolClosed = modelPool.stats()

    expect(poolClosed.loaded).toBe(0)
    expect(poolClosed.pids).toEqual([])
  }, 60_000)
})

describe('leak growth limits', () => {
  const base = {
    heapBytes: 1000,
    domNodes: 100,
    windowListeners: 2,
    documentListeners: 2,
    resourceCount: 3,
    fdCount: 10,
  }

  it('accepts a snapshot that stays inside every limit', () => {
    expect(leakFailures(base, { ...base, heapBytes: 1500 })).toEqual([])
  })

  it('reports the heap growth past its limit', () => {
    const after = { ...base, heapBytes: base.heapBytes + LEAK_LIMITS.heapBytes + 1 }

    expect(leakFailures(base, after)).toEqual([
      `heapBytes grew by ${String(LEAK_LIMITS.heapBytes + 1)} over ${String(LEAK_LIMITS.heapBytes)}`,
    ])
  })

  it('subtracts a snapshot that shrank', () => {
    expect(leakDelta(base, { ...base, domNodes: 90 }).domNodes).toBe(-10)
  })

  it('ignores a null file descriptor count', () => {
    expect(leakFailures({ ...base, fdCount: null }, { ...base, fdCount: null })).toEqual([])
  })
})
