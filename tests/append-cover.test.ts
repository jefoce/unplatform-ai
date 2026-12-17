import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-append-cover-'))

process.env.STORAGE_ROOT = root

const append = await import('../src/server/edits/append-version')
const edits = await import('../src/server/repos/edit-stacks')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function version(id: string): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `edits/${randomUUID()}/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label: 'Upscale 2x',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

interface RootStack {
  recordId: string
  coverId: string
}

async function stackWithRoot(): Promise<RootStack> {
  const recordId = randomUUID()
  const rootVersion = version(randomUUID())

  const stack: EditStack = {
    recordId,
    coverId: rootVersion.id,
    versions: [rootVersion],
  }

  await edits.saveEditStack(stack)

  return { recordId, coverId: rootVersion.id }
}

describe('append edit version cover', () => {
  it('keeps the completed cover when a failed version is appended', async () => {
    const stack = await stackWithRoot()

    const failed: EditVersion = {
      ...version(randomUUID()),
      status: 'failed',
    }

    await append.appendEditVersion({ recordId: stack.recordId, root: null, version: failed })

    const stored = await edits.readEditStack(stack.recordId)

    expect(isNil(stored)).toBe(false)
    expect(stored?.coverId).toBe(stack.coverId)
  })
})
