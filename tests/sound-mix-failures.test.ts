import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { PLAIN_MIX } from '@/core/sound-mix/mix'

import {
  appendEditVersion,
  createGenerationLinkUpload,
  forgetSplits,
  getUpload,
  mocks,
  newRecord,
  onlyVersion,
  pathOf,
  QUIET,
  readEditStack,
  recordMixTarget,
  repairLinkedUploads,
  root,
  save,
  sha,
  sweepInterruptedTemps,
  toolVersion,
  uploadPaths,
  video,
} from './helpers/sound-mix'

describe('the answer of a save', () => {
  it('reaches the page as a success for a mix and for a reset, and as an error otherwise', async () => {
    const { target } = await newRecord()

    expect(await save(target, QUIET)).toEqual({ isComplete: true })
    expect(await save(target, PLAIN_MIX)).toEqual({ isComplete: true })
    await expect(save(target, PLAIN_MIX)).rejects.toThrow('Nothing to change')
  })
})

describe('a video that changes while its sound is mixed', () => {
  it('never puts the sound of the original on a new version', async () => {
    const { recordId, original, target } = await newRecord()
    const tool = toolVersion(`edits/${recordId}/${randomUUID()}.mp4`)
    const originalRef = `videos/${recordId}.mp4`

    await forgetSplits()

    // A tool finishes first. It makes the first stack, and its result is the cover.
    mocks.during = async () => {
      await fs.mkdir(path.join(root, 'edits', recordId), { recursive: true })
      await fs.copyFile(video, path.join(root, tool.file))

      const base = { ...toolVersion(originalRef), label: 'Original' }

      await appendEditVersion({ recordId, root: base, version: tool, parentId: base.id })
    }

    await save(target, QUIET)

    const stack = await readEditStack(recordId)

    expect(stack?.coverId).toBe(tool.id)
    expect(stack?.versions[1]).toMatchObject({ file: tool.file })
    expect(stack?.versions[1]?.sound).toBeUndefined()
    expect(stack?.versions[0]?.sound).toEqual({ original: originalRef, mix: QUIET })
    await fs.access(original)
  })

  it('refuses when the version was deleted meanwhile, and leaves no file', async () => {
    const { recordId } = await newRecord()
    const first = await recordMixTarget({ recordId, versionId: null })
    const signal = new AbortController().signal

    await first.save({ file: video, mix: QUIET, signal })

    const version = await onlyVersion(recordId)
    const second = await recordMixTarget({ recordId, versionId: version.id })
    const { saveEditStack } = await import('@/server/repos/edit-stacks')
    const other = toolVersion(`videos/${recordId}.mp4`)

    await saveEditStack({ recordId, coverId: other.id, versions: [other] })

    const before = await fs.readdir(path.join(root, 'edits', recordId))

    await expect(second.save({ file: video, mix: [0, 1, 0], signal })).rejects.toThrow('changed')
    expect(await fs.readdir(path.join(root, 'edits', recordId))).toEqual(before)
  })
})

describe('cancelling', () => {
  it('during the save changes nothing and leaves no file', async () => {
    const { recordId, target } = await newRecord()
    const { save: store } = await recordMixTarget(target)

    await expect(store({ file: video, mix: QUIET, signal: AbortSignal.abort() })).rejects.toThrow()

    expect(await readEditStack(recordId)).toBeNull()
    expect(await fs.readdir(path.join(root, 'edits', recordId))).toEqual([])
  })

  it('during a reset keeps the mix', async () => {
    const { recordId, target } = await newRecord()

    await save(target, QUIET)

    const { restore } = await recordMixTarget(target)

    await expect(restore(AbortSignal.abort())).rejects.toThrow()
    expect((await onlyVersion(recordId)).sound?.mix).toEqual(QUIET)
  })
})

/** What a start of the app does with links and unused files. */
async function restart(): Promise<void> {
  await sweepInterruptedTemps(await repairLinkedUploads())
}

describe('a reference that can not follow', () => {
  it('does not make the save fail, and is repaired before unused files are removed', async () => {
    const { recordId, target } = await newRecord()
    const link = await createGenerationLinkUpload(recordId)
    const media = uploadPaths(link.id, link.ext).media

    await save(target, QUIET)
    mocks.linkFails = true
    expect(await save(target, [0, 1, 1])).toEqual({ isComplete: false })

    const version = await onlyVersion(recordId)

    expect(version.sound?.mix).toEqual([0, 1, 1])

    // The link still plays the earlier mix, whose file was kept for it.
    await fs.access(media)
    expect(await sha(media)).not.toBe(await sha(await pathOf(version.file)))

    mocks.linkFails = false
    await restart()

    expect(await sha(media)).toBe(await sha(await pathOf(version.file)))
    expect(await fs.readdir(path.join(root, 'edits', recordId))).toHaveLength(2)
  })

  it.each(['symlink', 'hardlink', 'copy'] as const)(
    'is repaired when only its record could not be written and a reset came first (%s)',
    async (linkMode) => {
      mocks.linkMode = linkMode

      const { recordId, original, target } = await newRecord()
      const link = await createGenerationLinkUpload(recordId)
      const media = uploadPaths(link.id, link.ext).media

      mocks.recordFails = true
      expect(await save(target, QUIET)).toEqual({ isComplete: false })

      // The file has moved on, and its record still names the original.
      expect(await sha(media)).not.toBe(await sha(original))
      expect((await getUpload(link.id))?.target).toBe(link.target)

      // As long as the link is uncertain, the file it may point at stays.
      expect(await save(target, PLAIN_MIX)).toEqual({ isComplete: false })
      await fs.access(media)

      mocks.recordFails = false
      await restart()

      expect(await sha(media)).toBe(await sha(original))
      expect(await getUpload(link.id)).toMatchObject({ linkMode, missing: false })
      expect(await getUpload(link.id)).not.toHaveProperty('isRelinking')
      expect(await fs.readdir(path.join(root, 'edits', recordId))).toEqual(['stack.json'])
    },
  )

  it('is made good by the reset itself when the disk works again', async () => {
    const { recordId, original, target } = await newRecord()
    const link = await createGenerationLinkUpload(recordId)

    mocks.recordFails = true
    await save(target, QUIET)
    mocks.recordFails = false

    expect(await save(target, PLAIN_MIX)).toEqual({ isComplete: true })
    expect(await sha(uploadPaths(link.id, link.ext).media)).toBe(await sha(original))
  })

  it('leaves links alone that have nothing to do with a mix', async () => {
    const { recordId } = await newRecord()
    const link = await createGenerationLinkUpload(recordId)

    await repairLinkedUploads()

    expect((await getUpload(link.id))?.target).toBe(link.target)
  })
})

describe('a file that changes during its split', () => {
  it('does not find the parts of its earlier sound', async () => {
    const { splitFile } = await import('@/server/editor/split-sound')
    const file = path.join(root, `${randomUUID()}.mp4`)
    const body = { kind: 'scene', fromSec: 0, lengthSec: 1, name: 'x' } as const
    const request = { body, signal: new AbortController().signal, onProgress: vi.fn() }

    await fs.copyFile(video, file)
    await forgetSplits()

    mocks.during = async () => {
      await fs.appendFile(file, 'changed')
    }

    await splitFile(file, request)
    mocks.during = null
    mocks.runs = 0
    await splitFile(file, request)

    expect(mocks.runs).toBe(1)
  })
})
