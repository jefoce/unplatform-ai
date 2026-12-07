import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-mask-apply-cancel-'))

process.env.STORAGE_ROOT = root

const append = await import('../src/server/edits/append-version')
const edits = await import('../src/server/repos/edit-stacks')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function version(label: string): EditVersion {
  const id = randomUUID()

  return {
    id,
    parentId: null,
    toolId: 'mask',
    file: `edits/${randomUUID()}/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

async function stackWithRoot(): Promise<EditStack> {
  const recordId = randomUUID()
  const rootVersion = version('Original')
  const stack: EditStack = { recordId, coverId: rootVersion.id, versions: [rootVersion] }

  await edits.saveEditStack(stack)

  return stack
}

describe('mask apply cancel', () => {
  it('does not append a version when the run was aborted', async () => {
    const stack = await stackWithRoot()
    const controller = new AbortController()
    controller.abort()

    await expect(
      append.appendEditVersion({
        recordId: stack.recordId,
        root: null,
        version: version('Run with'),
        signal: controller.signal,
      }),
    ).rejects.toThrow()

    const stored = await edits.readEditStack(stack.recordId)

    expect(stored?.versions).toHaveLength(1)
  })

  it('appends the version when the signal is still live', async () => {
    const stack = await stackWithRoot()
    const controller = new AbortController()

    await append.appendEditVersion({
      recordId: stack.recordId,
      root: null,
      version: version('Run with'),
      signal: controller.signal,
    })

    const stored = await edits.readEditStack(stack.recordId)

    expect(stored?.versions).toHaveLength(2)
  })
})
