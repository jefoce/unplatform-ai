import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolStatus } from '@/core/tools/tool-types'
import type * as ToolsRepo from '@/server/repos/tools'

const TOOLS_ROOT = path.join(os.tmpdir(), `tools-core-${process.pid}-${Date.now()}`)

export const TOOLS_DIR = path.join(TOOLS_ROOT, 'tools')

process.env.STORAGE_ROOT = TOOLS_ROOT

export async function openToolsRepo(): Promise<typeof ToolsRepo> {
  return import('@/server/repos/tools')
}

export async function resetTools(): Promise<void> {
  await fs.rm(TOOLS_ROOT, { recursive: true, force: true })
  await fs.mkdir(TOOLS_DIR, { recursive: true })
}

interface MarkStatusParams {
  repo: typeof ToolsRepo
  id: string
  status: ToolStatus
}

export async function markStatus(params: MarkStatusParams): Promise<void> {
  const { repo, id, status } = params

  await repo.updateTool(id, (current) => {
    return { ...current, status }
  })
}

export function waitForAbort(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    signal.addEventListener('abort', () => {
      resolve()
    })
  })
}

export function makeTool(overrides: Partial<ToolRecord> = {}): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-1' },
    inputs: { scale: 2 },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
    ...overrides,
  }
}
