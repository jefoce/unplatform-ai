import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { PLAIN_MIX } from '@/core/sound-mix/mix'

import { breakReads, denyFile } from './helpers/broken-reads'
import {
  appendEditVersion,
  newRecord,
  onlyVersion,
  QUIET,
  readEditStack,
  recordMixTarget,
  root,
  save,
  sweepInterruptedTemps,
  toolVersion,
  video,
} from './helpers/sound-mix'

afterEach(() => {
  vi.restoreAllMocks()
})

interface EditedRecord {
  recordId: string
  dir: string
  stackFile: string
  toolId: string
}

/** A video with its original and one edit, which is the cover. */
async function editedRecord(): Promise<EditedRecord> {
  const { recordId } = await newRecord()
  const dir = path.join(root, 'edits', recordId)
  const tool = toolVersion(`edits/${recordId}/${randomUUID()}.mp4`)
  const base = { ...toolVersion(`videos/${recordId}.mp4`), label: 'Original' }

  await fs.mkdir(dir, { recursive: true })
  await fs.copyFile(video, path.join(root, tool.file))
  await appendEditVersion({ recordId, root: base, version: tool, parentId: base.id })

  return { recordId, dir, stackFile: path.join(dir, 'stack.json'), toolId: tool.id }
}

type Break = (stackFile: string) => Promise<void>

const DAMAGED: Break = async (stackFile) => {
  const text = await fs.readFile(stackFile, 'utf8')

  await fs.writeFile(stackFile, text.slice(0, -20))
}

const FAILING: Break = (stackFile) => {
  breakReads(stackFile, 'EIO')

  return Promise.resolve()
}

describe.each([
  ['damaged', DAMAGED],
  ['behind a failing disk', FAILING],
])('an edit history that is %s', (_, breakStack) => {
  it.each(['its cover', 'the version on screen'])(
    'is not replaced by a save of %s',
    async (what) => {
      const { recordId, dir, stackFile, toolId } = await editedRecord()
      const versionId = what === 'its cover' ? null : toolId

      await breakStack(stackFile)

      const names = await fs.readdir(dir)

      await expect(save({ recordId, versionId }, QUIET)).rejects.toThrow('can not be read')
      await expect(save({ recordId, versionId }, PLAIN_MIX)).rejects.toThrow('can not be read')
      vi.restoreAllMocks()
      expect(await fs.readdir(dir)).toEqual(names)
    },
  )

  it('is not replaced when it breaks while the sound is mixed', async () => {
    const { recordId, dir, stackFile } = await editedRecord()
    const target = await recordMixTarget({ recordId, versionId: null })
    const { signal } = new AbortController()

    await breakStack(stackFile)

    const before = await fs.open(stackFile).then(async (file) => {
      const text = await file.readFile('utf8')

      await file.close()

      return text
    })

    await expect(target.save({ file: video, mix: QUIET, signal })).rejects.toThrow(
      'can not be read',
    )

    vi.restoreAllMocks()
    expect(await fs.readFile(stackFile, 'utf8')).toBe(before)
    expect((await fs.readdir(dir)).length).toBeGreaterThanOrEqual(2)
  })
})

describe('a video without an edit history', () => {
  it('gets its first one', async () => {
    const { recordId, target } = await newRecord()

    await save(target, QUIET)
    expect((await onlyVersion(recordId)).sound?.mix).toEqual(QUIET)
  })

  it('refuses a version that a stale page still names', async () => {
    const { recordId } = await newRecord()

    await expect(save({ recordId, versionId: randomUUID() }, QUIET)).rejects.toThrow('has changed')
    expect(await readEditStack(recordId)).toBeNull()
  })
})

describe('the cleanup at start', () => {
  it.each(['EACCES', 'EIO'])('skips only the history it can not read (%s)', async (code) => {
    const broken = await editedRecord()
    const healthy = await editedRecord()
    const gone = await editedRecord()
    const orphan = path.join(healthy.dir, `${randomUUID()}.mp4`)
    const names = await fs.readdir(broken.dir)

    await fs.writeFile(orphan, 'x')
    await fs.rm(gone.stackFile)

    denyFile(broken.stackFile, code)
    await sweepInterruptedTemps()
    vi.restoreAllMocks()

    expect(await fs.readdir(broken.dir)).toEqual(names)
    await expect(fs.access(orphan)).rejects.toThrow()
    expect(await fs.readdir(healthy.dir)).toHaveLength(2)

    // No history for sure, so nothing owns the file that was left.
    expect(await fs.readdir(gone.dir)).toEqual([])
  })
})
