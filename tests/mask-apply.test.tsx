import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { EDIT_STACK_FILE_NAME } from '../src/core/edits/edit-stack-types'
import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import type { CleanUpResult } from '../src/server/tools/clean-up/engine'
import type { SourceImage } from '../src/server/tools/source'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-mask-apply-cancel-'))

process.env.STORAGE_ROOT = root

const append = await import('../src/server/edits/append-version')
const editFiles = await import('../src/server/edits/edit-files')
const edits = await import('../src/server/repos/edit-stacks')
const cleanUpRun = await import('../src/server/tools/clean-up/run')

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

function abortOnCheck(limit: number): AbortSignal {
  let calls = 0
  const signal = {
    aborted: false,
    reason: undefined,
    onabort: null,
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return true
    },
    throwIfAborted() {
      calls += 1

      if (calls >= limit) {
        throw new DOMException('The operation was aborted', 'AbortError')
      }
    },
  }

  return signal as unknown as AbortSignal
}

function sourceOf(stack: EditStack): SourceImage {
  const root = stack.versions[0]

  if (root === undefined) {
    throw new Error('stack has no root version')
  }

  return {
    recordId: stack.recordId,
    file: root.file,
    ref: root.file,
    width: root.width,
    height: root.height,
    hasAlpha: root.hasAlpha,
    parentVersionId: null,
  }
}

function cleanUpResult(): CleanUpResult {
  return { data: Buffer.from('preview'), width: 64, height: 64, ext: 'png', hasAlpha: false }
}

describe('clean up version abort', () => {
  it('removes the orphan file and leaves the stack unchanged', async () => {
    const stack = await stackWithRoot()
    const dir = editFiles.editRecordDir(stack.recordId)

    await expect(
      cleanUpRun.appendCleanUpVersion({
        source: sourceOf(stack),
        result: cleanUpResult(),
        signal: abortOnCheck(2),
      }),
    ).rejects.toThrow()

    const stored = await edits.readEditStack(stack.recordId)
    const files = await fs.readdir(dir)

    expect(stored?.versions).toHaveLength(1)
    expect(files).toEqual([EDIT_STACK_FILE_NAME])
  })
})
