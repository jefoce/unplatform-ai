import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { GenerationRecord } from '../src/core/schemas/generation-record'
import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-video-edit-jobs-${process.pid}-${Date.now()}`)

process.env.STORAGE_ROOT = ROOT

const fetchContent = vi.hoisted(() => {
  return vi.fn<() => Promise<Response>>()
})

vi.mock('@/server/providers/registry', () => {
  return {
    getVideoProvider: () => {
      return { fetchContent }
    },
  }
})

const { makeTestVideo } = await import('@/server/media/ffmpeg')
const { queueDownload, waitForDownloadsDone } = await import('@/server/jobs/download-queue')
const { completedJob } = await import('@/server/jobs/download-resume')
const { deleteGeneration } = await import('@/server/jobs/generation-actions')
const { discardAttachedGeneration } = await import('@/server/jobs/video-edit-result')
const { readEditStack } = await import('@/server/repos/edit-stacks')

const { deleteGenerationFiles, getGeneration, listVisibleGenerations, saveGeneration } =
  await import('@/server/repos/generations')

const { editTargetOf } = await import('@/server/services/edit-target')
const { createFileUpload, createGenerationLinkUpload } = await import('@/server/uploads/uploads')
const { listGenerationHistory } = await import('@/server/services/history-list')

const CLIP = path.join(ROOT, 'clip.mp4')

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'videos'), { recursive: true })
  await fs.mkdir(path.join(ROOT, 'uploads'), { recursive: true })
  await makeTestVideo(CLIP, { width: 640, height: 360, durationSec: 1 })
})

beforeEach(async () => {
  const bytes = await fs.readFile(CLIP)

  fetchContent.mockImplementation(async () => {
    return new Response(new Uint8Array(bytes))
  })
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

async function sourceVideo(): Promise<GenerationRecord> {
  const id = randomUUID()

  await fs.copyFile(CLIP, path.join(ROOT, 'videos', `${id}.mp4`))

  return saveGeneration(
    storedRecord(id, { output: { video: `${id}.mp4`, width: 640, height: 360, durationSec: 1 } }),
  )
}

interface EditOfParams {
  sourceId: string
  versionId?: string
}

async function editOf(params: EditOfParams): Promise<GenerationRecord> {
  const { sourceId, versionId } = params

  return saveGeneration(
    storedRecord(randomUUID(), {
      status: 'in_progress',
      job: { id: 'job', submittedAt: new Date().toISOString() },
      attachedTo: { recordId: sourceId, versionId: versionId ?? sourceId },
    }),
  )
}

async function finish(record: GenerationRecord): Promise<GenerationRecord | null> {
  await queueDownload(record, completedJob(record))
  expect(await waitForDownloadsDone(20_000)).toBe(true)

  return getGeneration(record.id)
}

describe('result of an edit', () => {
  it('becomes the newest version of the video it changed', async () => {
    const source = await sourceVideo()
    const run = await editOf({ sourceId: source.id })
    const saved = await finish(run)
    const stack = await readEditStack(source.id)

    expect(saved?.status).toBe('completed')
    expect(stack?.versions).toHaveLength(2)

    const [original, edited] = stack?.versions ?? []

    expect(edited).toMatchObject({
      parentId: original?.id,
      toolId: 'edit',
      label: 'Edit',
      generationId: run.id,
      width: 640,
      height: 360,
    })

    expect(stack?.coverId).toBe(edited?.id)
    expect(await getGeneration(source.id)).toMatchObject({ edits: { count: 2 } })

    const cards = await listVisibleGenerations()

    expect(
      cards.map((card) => {
        return card.id
      }),
    ).toContain(source.id)

    expect(
      cards.map((card) => {
        return card.id
      }),
    ).not.toContain(run.id)
  })

  it('starts two edits of the original from the original', async () => {
    const source = await sourceVideo()
    const first = await editOf({ sourceId: source.id })
    const second = await editOf({ sourceId: source.id })

    await finish(first)
    await finish(second)

    const versions = (await readEditStack(source.id))?.versions ?? []

    expect(versions).toHaveLength(3)
    expect(versions[2]?.parentId).toBe(versions[0]?.id)
  })

  it('adds no second version when the app stopped before the record was saved', async () => {
    const source = await sourceVideo()
    const run = await editOf({ sourceId: source.id })

    await finish(run)
    await finish(await saveGeneration(run))

    expect((await readEditStack(source.id))?.versions).toHaveLength(2)
  })

  it('is kept as its own item when the video is gone', async () => {
    const source = await sourceVideo()
    const run = await editOf({ sourceId: source.id })

    await deleteGenerationFiles(source.id)

    const saved = await finish(run)

    expect(saved).toMatchObject({ status: 'completed', output: { video: `${run.id}.mp4` } })
    expect(saved?.attachedTo).toBeUndefined()

    expect(
      (await listVisibleGenerations()).map((card) => {
        return card.id
      }),
    ).toContain(run.id)
  })
})

async function attachedIds(): Promise<string[]> {
  const response = await listGenerationHistory(
    new Request('http://127.0.0.1/api/generations?attached=1'),
  )

  const body = (await response.json()) as { items: GenerationRecord[] }

  return body.items.map((item) => {
    return item.id
  })
}

describe('clip from History', () => {
  it('keeps its source when the same file was uploaded before', async () => {
    const source = await sourceVideo()

    const loose = await createFileUpload({
      bytes: await fs.readFile(CLIP),
      originalName: 'again.mp4',
    })

    const linked = await createGenerationLinkUpload(source.id)

    expect(linked.id).not.toBe(loose.id)
    expect(linked.sourceRecordId).toBe(source.id)

    expect(
      await editTargetOf(
        { ...source.input, tab: 'edit', editSource: linked.id },
        { [linked.id]: linked },
      ),
    ).toEqual({ recordId: source.id, versionId: source.id })
  })
})

describe('runs of a video', () => {
  it('are listed while they run and after they fail, not after they finish', async () => {
    const source = await sourceVideo()
    const running = await editOf({ sourceId: source.id })

    const failed = await saveGeneration({
      ...(await editOf({ sourceId: source.id })),
      status: 'failed',
      error: 'No',
    })

    const done = await editOf({ sourceId: source.id })

    await finish(done)

    const ids = await attachedIds()

    expect(ids).toEqual(expect.arrayContaining([running.id, failed.id]))
    expect(ids).not.toContain(done.id)
  })

  it('go away with the video', async () => {
    const source = await sourceVideo()
    const run = await editOf({ sourceId: source.id })

    await finish(run)

    expect(await deleteGeneration(source.id)).toBe('deleted')
    expect(await getGeneration(run.id)).toBeNull()
  })

  it('keep their cost but no file when their version is deleted', async () => {
    const source = await sourceVideo()
    const run = await editOf({ sourceId: source.id })

    await finish(run)
    await discardAttachedGeneration(run.id)

    const kept = await getGeneration(run.id)

    expect(kept).toMatchObject({ status: 'cancelled', cost: run.cost })
    expect(kept?.output).toBeUndefined()
    await expect(fs.stat(path.join(ROOT, 'videos', `${run.id}.mp4`))).rejects.toThrow('ENOENT')
    expect(await attachedIds()).not.toContain(run.id)
  })
})
