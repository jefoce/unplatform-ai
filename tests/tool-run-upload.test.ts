import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolRole } from '@/core/tools/tool-types'
import type * as RegistryModule from '@/server/jobs/tool-registry'
import type * as ToolsModule from '@/server/repos/tools'

const ROOT = path.join(os.tmpdir(), `tool-run-upload-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let registry: typeof RegistryModule
let tools: typeof ToolsModule

interface RoleCase {
  role: ToolRole
  inputs: ToolRecord['inputs']
}

const ROLES: RoleCase[] = [
  { role: 'upscale', inputs: { scale: 2 } },
  { role: 'remove_background', inputs: { edge: 'soft' } },
  { role: 'clean_up', inputs: { engine: 'fast', mask: 'mask' } },
  { role: 'restore', inputs: { kind: 'faces' } },
  { role: 'blur_background', inputs: { strength: 50 } },
  { role: 'mask_apply', inputs: { maskIds: ['mask'], invert: false, grow: 0, feather: 0 } },
  { role: 'upscale_video', inputs: { scale: 2 } },
  { role: 'remove_background_video', inputs: { edge: 'soft' } },
  { role: 'smooth_motion', inputs: { mode: '2x' } },
]

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  registry = await import('@/server/jobs/tool-registry')
  tools = await import('@/server/repos/tools')
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

function uploadTool(item: RoleCase): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: item.role,
    engine: 'builtin',
    source: { uploadId: `upload-${item.role}` },
    inputs: item.inputs,
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
    outputs: [],
  }
}

describe('upload sources', () => {
  it.each(ROLES)('rejects $role before compute', async (item) => {
    const tool = uploadTool(item)

    await tools.saveTool(tool)

    const started = performance.now()

    await expect(
      registry.LOCAL_TOOL_RUNNERS[item.role]({
        id: tool.id,
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow()

    expect(performance.now() - started).toBeLessThan(100)
  })
})
