import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import { PLAIN_MIX } from '@/core/sound-mix/mix'

import {
  createGenerationLinkUpload,
  getUpload,
  loadGeneration,
  loudness,
  mocks,
  newRecord,
  onlyVersion,
  pathOf,
  pictureSha,
  QUIET,
  readEditStack,
  root,
  save,
  sha,
  soundMixState,
  sweepInterruptedTemps,
  uploadPaths,
  video,
} from './helpers/sound-mix'

describe('mixing the sound of a History video', () => {
  it('changes the version in place and keeps the original and the picture', async () => {
    const { recordId, original, target } = await newRecord()
    const before = await sha(original)

    await save(target, QUIET)

    const version = await onlyVersion(recordId)
    const mixed = await pathOf(`edits/${recordId}/${version.id}`)

    expect(await sha(original)).toBe(before)
    expect(await pictureSha(mixed)).toBe(await pictureSha(original))
    expect((await loudness(mixed)) - (await loudness(original))).toBeCloseTo(-9.5, 0)
    expect(await soundMixState(target)).toEqual({ hasAudio: true, mix: QUIET })
    expect((await loadGeneration(recordId))?.edits).toMatchObject({ count: 1 })
  })

  it('starts from the original again, and a player sees each change', async () => {
    const { recordId, original, target } = await newRecord()

    await save(target, QUIET)

    const first = await onlyVersion(recordId)
    const firstRev = (await loadGeneration(recordId))?.edits?.soundRev

    await save(target, [1, 1, 0.5])

    const second = await onlyVersion(recordId)
    const gain = (await loudness(await pathOf(second.file))) - (await loudness(original))

    expect(second.id).toBe(first.id)
    expect(gain).toBeCloseTo(-1.6, 0)
    expect((await loadGeneration(recordId))?.edits?.soundRev).not.toBe(firstRev)
    await expect(pathOf(first.file).then(fs.access)).rejects.toThrow()
  })

  it('brings exactly the original back', async () => {
    const { recordId, original, target } = await newRecord()

    await save(target, QUIET)

    const mixed = await pathOf((await onlyVersion(recordId)).file)

    await save(target, PLAIN_MIX)

    const version = await onlyVersion(recordId)

    expect(await pathOf(version.file)).toBe(original)
    expect(version.sound).toBeUndefined()
    expect((await loadGeneration(recordId))?.edits).not.toHaveProperty('soundRev')
    await expect(fs.access(mixed)).rejects.toThrow()
  })
})

describe('a mixed History video', () => {
  it('keeps an original that is itself an edit through the cleanup at start', async () => {
    const { recordId, target } = await newRecord()

    await save(target, QUIET)

    const stack = await readEditStack(recordId)
    const version = await onlyVersion(recordId)
    const file = `edits/${recordId}/${randomUUID()}.mp4`
    const upscaled = path.join(root, file)
    const { saveEditStack } = await import('@/server/repos/edit-stacks')

    await fs.copyFile(video, upscaled)

    const tool: EditVersion = { ...version, id: randomUUID(), parentId: version.id, file }

    delete tool.sound

    await saveEditStack({
      recordId,
      coverId: tool.id,
      versions: [...(stack?.versions ?? []), tool],
    })

    await save({ recordId, versionId: tool.id }, QUIET)
    await sweepInterruptedTemps()
    await fs.access(upscaled)

    const names = await fs.readdir(path.dirname(upscaled))

    // Two mixes, one original and the stack itself.
    expect(names).toHaveLength(4)
  })

  it('takes references to the video along', async () => {
    const { recordId, original, target } = await newRecord()
    const link = await createGenerationLinkUpload(recordId)
    const media = uploadPaths(link.id, link.ext).media

    await save(target, QUIET)

    const mixed = await sha(await pathOf((await onlyVersion(recordId)).file))

    expect(await sha(media)).toBe(mixed)
    expect(await sha(await pathOf(`uploads/${link.id}`))).toBe(mixed)
    expect((await getUpload(link.id))?.sha256).toBeUndefined()

    await save(target, PLAIN_MIX)

    expect(await sha(media)).toBe(await sha(original))
  })

  it('splits once for every later mix and for a copy of the file', async () => {
    const { target } = await newRecord()
    const other = await newRecord()

    await save(target, QUIET)
    mocks.runs = 0
    await save(target, [0, 1, 0])
    await save(other.target, [0, 0, 1])

    expect(mocks.runs).toBe(0)
  })

  it('has nothing to do for a video that was never mixed', async () => {
    const { recordId, target } = await newRecord()

    await expect(save(target, PLAIN_MIX)).rejects.toThrow('Nothing to change')
    expect(await readEditStack(recordId)).toBeNull()
  })
})
