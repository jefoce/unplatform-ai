import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { PLAIN_MIX } from '@/core/sound-mix/mix'

import { breakReads } from './helpers/broken-reads'
import {
  createGenerationLinkUpload,
  mocks,
  newRecord,
  onlyVersion,
  pathOf,
  QUIET,
  repairLinkedUploads,
  root,
  save,
  sha,
  sweepInterruptedTemps,
  uploadPaths,
} from './helpers/sound-mix'

const MODES = ['symlink', 'hardlink', 'copy'] as const

afterEach(() => {
  vi.restoreAllMocks()
})

async function restart(): Promise<void> {
  await sweepInterruptedTemps(await repairLinkedUploads())
}

interface MixedLink {
  recordId: string
  originalSha: string
  media: string
  json: string

  /** File of the mix the link has now. */
  mixed: string
}

interface CutLink extends MixedLink {
  text: string
  cut: string
}

async function mixedLink(linkMode: (typeof MODES)[number]): Promise<MixedLink> {
  mocks.linkMode = linkMode

  const { recordId, original, target } = await newRecord()
  const link = await createGenerationLinkUpload(recordId)
  const { media, json } = uploadPaths(link.id, link.ext)

  await save(target, QUIET)

  const mixed = await pathOf((await onlyVersion(recordId)).file)

  expect(await sha(media)).toBe(await sha(mixed))

  return { recordId, originalSha: await sha(original), media, json, mixed }
}

describe.each(MODES)('a link that can not be read during a reset (%s)', (linkMode) => {
  it('keeps its file, and gets the original once it can be read', async () => {
    const { recordId, originalSha, media, json, mixed } = await mixedLink(linkMode)

    breakReads(json, 'EIO')
    expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: false })
    await fs.access(mixed)
    await fs.access(media)

    // The first start has the same problem, the second one does not.
    await restart()
    await fs.access(mixed)
    await fs.access(media)

    vi.restoreAllMocks()
    await restart()
    expect(await sha(media)).toBe(originalSha)
    await expect(fs.access(mixed)).rejects.toThrow()
  })

  it('keeps its file through a start where the link still can not be replaced', async () => {
    const { recordId, originalSha, media, mixed } = await mixedLink(linkMode)

    mocks.linkFails = true
    expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: false })
    await restart()
    await fs.access(mixed)
    expect(await sha(media)).toBe(await sha(mixed))

    mocks.linkFails = false
    await restart()
    expect(await sha(media)).toBe(originalSha)
    await expect(fs.access(mixed)).rejects.toThrow()
  })
})

/** A new file in the folder makes the index read everything again. */
async function touchFolder(json: string): Promise<void> {
  await fs.writeFile(path.join(path.dirname(json), `${randomUUID()}.txt`), 'x')
}

describe('uploads the index could not read', () => {
  it('still count when their link is in the way of a reset', async () => {
    const { recordId, json, mixed } = await mixedLink('symlink')

    await touchFolder(json)
    breakReads(json, 'EACCES')

    expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: false })
    await fs.access(mixed)
  })

  it('count for the record they name when they are damaged', async () => {
    const { recordId, json, mixed } = await mixedLink('symlink')
    const other = await newRecord()
    const text = await fs.readFile(json, 'utf8')

    await fs.writeFile(json, text.replace('"kind"', '"kin"'))
    await touchFolder(json)

    expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: false })
    expect(await save(other.target, QUIET)).toEqual({ isComplete: true })
    await restart()
    await fs.access(mixed)

    await fs.writeFile(json, text)
  })

  describe.each([
    ['before the record it names', '"sourceRecordId"', 0],
    ['inside the id of that record', '"sourceRecordId"', 30],
  ])('that were cut off %s', (_, key, extra) => {
    async function cutLink(): Promise<CutLink> {
      const link = await mixedLink('symlink')
      const text = await fs.readFile(link.json, 'utf8')
      const cut = text.slice(0, text.indexOf(key) + extra)

      return { ...link, text, cut }
    }

    it('keep the file through a reset and a start, until they are repaired', async () => {
      const { recordId, originalSha, media, json, mixed, text, cut } = await cutLink()

      await fs.writeFile(json, cut)
      await touchFolder(json)
      expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: false })
      await restart()
      await fs.access(mixed)
      await fs.access(media)

      await fs.writeFile(json, text)
      await touchFolder(json)
      await restart()
      expect(await sha(media)).toBe(originalSha)
      await expect(fs.access(mixed)).rejects.toThrow()
    })

    it('stop the cleanup at a start on their own', async () => {
      const { recordId, json, text, cut } = await cutLink()
      const orphan = path.join(root, 'edits', recordId, `${randomUUID()}.mp4`)

      await fs.writeFile(orphan, 'x')
      await fs.writeFile(json, cut)
      await touchFolder(json)
      expect(await repairLinkedUploads()).toBe('all')
      await restart()
      await fs.access(orphan)

      await fs.writeFile(json, text)
      await touchFolder(json)
      await restart()
      await expect(fs.access(orphan)).rejects.toThrow()
    })
  })

  it('do not count when they were deleted', async () => {
    const { recordId, json, mixed } = await mixedLink('symlink')

    await fs.rm(json)

    expect(await save({ recordId, versionId: null }, PLAIN_MIX)).toEqual({ isComplete: true })
    await expect(fs.access(mixed)).rejects.toThrow()
  })
})

describe('a start that can not list the uploads', () => {
  it('removes no edit file at all', async () => {
    const { recordId } = await newRecord()
    const orphan = path.join(root, 'edits', recordId, `${randomUUID()}.mp4`)

    await fs.mkdir(path.dirname(orphan), { recursive: true })
    await fs.writeFile(orphan, 'x')
    await sweepInterruptedTemps('all')
    await fs.access(orphan)

    await sweepInterruptedTemps()
    await expect(fs.access(orphan)).rejects.toThrow()
  })
})
