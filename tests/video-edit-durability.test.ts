import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as AppendModule from '@/server/edits/append-version'
import type * as SummaryModule from '@/server/edits/record-summary'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-video-edit-durability-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const faults = vi.hoisted(() => {
  return { summary: 0, append: 0 }
})

vi.mock('@/server/edits/record-summary', async (original) => {
  const actual = await original<typeof SummaryModule>()

  return {
    ...actual,
    syncRecordEditSummary: async (recordId: string) => {
      if (faults.summary > 0) {
        faults.summary -= 1

        throw new Error('Summary write failed')
      }

      await actual.syncRecordEditSummary(recordId)
    },
  }
})

vi.mock('@/server/edits/append-version', async (original) => {
  const actual = await original<typeof AppendModule>()

  return {
    ...actual,
    appendEditVersion: async (params: AppendModule.AppendEditVersionParams) => {
      if (faults.append > 0) {
        faults.append -= 1

        throw new Error('Stack write failed')
      }

      await actual.appendEditVersion(params)
    },
  }
})

const { saveEditResult } = await import('@/server/jobs/video-edit-result')
const { makeTestVideo } = await import('@/server/media/ffmpeg')
const { readEditStack } = await import('@/server/repos/edit-stacks')

const { getGeneration, saveGeneration } = await import('@/server/repos/generations')

const CLIP = path.join(ROOT, 'clip.mp4')

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'videos'), { recursive: true })
  await makeTestVideo(CLIP, { width: 640, height: 360, durationSec: 1 })
})

beforeEach(() => {
  faults.summary = 0
  faults.append = 0
})

async function savedVideo(overrides: Partial<GenerationRecord> = {}): Promise<GenerationRecord> {
  const id = randomUUID()

  await fs.copyFile(CLIP, path.join(ROOT, 'videos', `${id}.mp4`))

  return saveGeneration(
    storedRecord(id, {
      output: { video: `${id}.mp4`, width: 640, height: 360, durationSec: 1 },
      ...overrides,
    }),
  )
}

async function editOf(source: GenerationRecord): Promise<GenerationRecord> {
  return savedVideo({ attachedTo: { recordId: source.id, versionId: source.id } })
}

function finish(run: GenerationRecord) {
  return saveEditResult({
    record: run,
    video: path.join(ROOT, 'videos', `${run.id}.mp4`),
    output: { video: `${run.id}.mp4`, width: 640, height: 360, durationSec: 1 },
  })
}

async function expectPlayable(source: GenerationRecord, runs: number): Promise<void> {
  const stack = await readEditStack(source.id)
  const versions = stack?.versions ?? []

  expect(versions).toHaveLength(runs + 1)

  for (const version of versions) {
    const stats = await fs.stat(path.join(ROOT, version.file))

    expect(stats.size).toBeGreaterThan(0)
  }

  expect((await getGeneration(source.id))?.edits).toMatchObject({
    count: runs + 1,
    coverId: stack?.coverId,
  })
}

describe('paid result of an edit', () => {
  it('keeps its file when the summary fails after the version was saved', async () => {
    const source = await savedVideo()
    const run = await editOf(source)

    faults.summary = 1

    await expect(finish(run)).rejects.toThrow('Summary write failed')
    expect(await finish(run)).toEqual(run.attachedTo)
    await expectPlayable(source, 1)
  })

  it('keeps its file when the video had versions before', async () => {
    const source = await savedVideo()

    await finish(await editOf(source))

    const run = await editOf(source)

    faults.summary = 1

    await expect(finish(run)).rejects.toThrow('Summary write failed')
    await finish(run)
    await expectPlayable(source, 2)
  })

  it('leaves no file behind when the version was not saved', async () => {
    const source = await savedVideo()
    const run = await editOf(source)

    faults.append = 1

    await expect(finish(run)).rejects.toThrow('Stack write failed')
    expect(await fs.readdir(path.join(ROOT, 'edits', source.id))).toEqual([])
    await finish(run)
    await expectPlayable(source, 1)
  })

  it('puts a missing file back from the download', async () => {
    const source = await savedVideo()
    const run = await editOf(source)

    await finish(run)

    const file = (await readEditStack(source.id))?.versions[1]?.file ?? ''

    await fs.rename(path.join(ROOT, file), path.join(ROOT, 'lost.mp4'))
    await finish(run)
    await expectPlayable(source, 1)
  })

  it('waits when the video or its versions cannot be read, and loses nothing', async () => {
    const source = await savedVideo()

    await finish(await editOf(source))

    const run = await editOf(source)
    const stackFile = path.join(ROOT, 'edits', source.id, 'stack.json')
    const files = [stackFile, path.join(ROOT, 'videos', `${source.id}.json`)]

    for (const file of files) {
      const text = await fs.readFile(file, 'utf8')

      await fs.writeFile(file, '{')
      await expect(finish(run)).rejects.toThrow('Unreadable json')
      expect(await fs.readFile(file, 'utf8')).toBe('{')
      await fs.writeFile(file, text)
    }

    expect(await finish(run)).toEqual(run.attachedTo)
    await expectPlayable(source, 2)
  })

  it('takes two results at the same time, each from the original', async () => {
    const source = await savedVideo()
    const first = await editOf(source)
    const second = await editOf(source)

    await Promise.all([finish(first), finish(second), finish(first)])
    await expectPlayable(source, 2)

    const [original, ...edits] = (await readEditStack(source.id))?.versions ?? []

    for (const edit of edits) {
      expect(edit.parentId).toBe(original?.id)
    }
  })
})
