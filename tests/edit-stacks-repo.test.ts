import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, describe, expect, it } from 'vitest'

import type { EditStack } from '../src/core/schemas/edit-stack'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-edits-repo-'))

process.env.STORAGE_ROOT = root

const repo = await import('../src/server/repos/edit-stacks')
const files = await import('../src/server/edits/edit-files')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

function makeStack(recordId: string): EditStack {
  const versionId = randomUUID()

  return {
    recordId,
    coverId: versionId,
    versions: [
      {
        id: versionId,
        parentId: null,
        toolId: 'upscale',
        file: files.editVersionRef({
          recordId,
          name: files.editVersionFileName({ versionId, ext: 'png' }),
        }),
        width: 1024,
        height: 1024,
        hasAlpha: false,
        label: 'Original',
        createdAt: '2026-01-01T00:00:00.000Z',
        status: 'completed',
      },
    ],
  }
}

describe('edit stack repo', () => {
  it('returns null when no stack exists', async () => {
    expect(await repo.readEditStack(randomUUID())).toBeNull()
    expect(await repo.readEditStack('not-a-uuid')).toBeNull()
  })

  it('writes and reads edits/<recordId>/stack.json', async () => {
    const recordId = randomUUID()
    const stack = makeStack(recordId)

    await repo.saveEditStack(stack)

    expect(await repo.readEditStack(recordId)).toEqual(stack)
    await expect(fs.stat(files.editStackPath(recordId))).resolves.toBeTruthy()
  })

  it('patches under the record lock', async () => {
    const recordId = randomUUID()
    const stack = makeStack(recordId)

    await repo.saveEditStack(stack)

    const next = await repo.updateEditStack(recordId, (current) => {
      const first = current.versions[0]

      return { ...current, coverId: isNil(first) ? current.coverId : first.id }
    })

    expect(next?.recordId).toBe(recordId)

    expect(
      await repo.updateEditStack(randomUUID(), (current) => {
        return current
      }),
    ).toBeNull()
  })

  it('removes the stack and every owned file it lists', async () => {
    const recordId = randomUUID()
    const stack = makeStack(recordId)
    const first = stack.versions[0]

    if (isNil(first)) {
      throw new Error('stack has no version')
    }

    const filePath = path.join(root, first.file)

    await fs.mkdir(path.dirname(filePath), { recursive: true })
    await fs.writeFile(filePath, 'png')
    await repo.saveEditStack(stack)

    await repo.deleteEditStack(recordId)

    await expect(fs.stat(files.editRecordDir(recordId))).rejects.toThrow()
    await expect(fs.stat(filePath)).rejects.toThrow()
  })
})

describe('edit version files', () => {
  it('removes version files and masks but keeps the original ref', async () => {
    const recordId = randomUUID()
    const versionId = randomUUID()
    const maskName = files.editMaskFileName({ versionId, index: 0, ext: 'png' })
    const maskRef = files.editVersionRef({ recordId, name: maskName })
    const maskPath = path.join(root, maskRef)
    const originalFile = `downloads/${randomUUID()}.mp4`
    const originalPath = path.join(root, originalFile)

    const stack: EditStack = {
      recordId,
      coverId: versionId,
      versions: [
        {
          id: versionId,
          parentId: null,
          toolId: 'upscale',
          file: originalFile,
          width: 64,
          height: 64,
          hasAlpha: false,
          masks: [maskRef],
          label: 'Original',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'completed',
        },
      ],
    }

    await fs.mkdir(path.dirname(maskPath), { recursive: true })
    await fs.mkdir(path.dirname(originalPath), { recursive: true })
    await fs.writeFile(maskPath, 'png')
    await fs.writeFile(originalPath, 'mp4')

    const version = stack.versions[0]

    if (isNil(version)) {
      throw new Error('stack has no version')
    }

    await files.removeEditVersionFiles(recordId, version)

    await expect(fs.stat(maskPath)).rejects.toThrow()
    await expect(fs.stat(originalPath)).resolves.toBeTruthy()
  })
})
