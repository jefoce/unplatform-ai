import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-edit-files-'))

process.env.STORAGE_ROOT = root

const files = await import('../src/server/fs/edit-files')

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('edit files', () => {
  it('builds edit paths under the storage root', () => {
    const recordId = randomUUID()

    expect(files.editRecordDir(recordId)).toBe(path.join(root, 'edits', recordId))
    expect(files.editStackPath(recordId)).toBe(path.join(root, 'edits', recordId, 'stack.json'))

    expect(files.editVersionRef({ recordId, name: `${recordId}.png` })).toBe(
      `edits/${recordId}/${recordId}.png`,
    )
  })

  it('rejects an invalid record id', () => {
    expect(() => {
      return files.editRecordDir('not-a-uuid')
    }).toThrow('Invalid edit record id: not-a-uuid')
  })

  it('normalizes extensions in version and mask names', () => {
    const versionId = randomUUID()

    expect(files.editVersionFileName({ versionId, ext: ' .PNG ' })).toBe(`${versionId}.png`)

    expect(files.editMaskFileName({ versionId, index: 2, ext: '.WEBP' })).toBe(
      `${versionId}-mask-2.webp`,
    )
  })

  it('removes the stack file and owned files, keeping other files', async () => {
    const recordId = randomUUID()
    const dir = files.editRecordDir(recordId)
    const owned = path.join(dir, `${randomUUID()}.png`)
    const other = path.join(dir, 'notes.txt')

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(files.editStackPath(recordId), '{}')
    await fs.writeFile(owned, 'png')
    await fs.writeFile(other, 'keep')

    await files.removeEditStackFiles(recordId)

    await expect(fs.stat(files.editStackPath(recordId))).rejects.toThrow()
    await expect(fs.stat(owned)).rejects.toThrow()
    await expect(fs.stat(other)).resolves.toBeTruthy()
  })

  it('removes the record directory when no files remain', async () => {
    const recordId = randomUUID()
    const dir = files.editRecordDir(recordId)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(files.editStackPath(recordId), '{}')

    await files.removeEditStackFiles(recordId)

    await expect(fs.stat(dir)).rejects.toThrow()
  })
})
