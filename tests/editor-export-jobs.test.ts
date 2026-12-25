import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorExportJob } from '@/core/editor/api'
import { DEFAULT_EXPORT, type ExportFormat } from '@/core/editor/export-settings'
import { EDITOR_EXPORT_FILES_KEPT } from '@/core/editor/limits'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-editor-jobs-'))

process.env.STORAGE_ROOT = root

const mocks = vi.hoisted(() => {
  return { render: vi.fn(), publish: vi.fn() }
})

vi.mock('@/server/editor/export', () => {
  return {
    assertExportable: vi.fn(),
    renderProject: mocks.render,
    saveExportToHistory: mocks.publish,
  }
})

const jobs = await import('@/server/editor/export-jobs')

interface RenderCall {
  dir: string
  signal: AbortSignal
  body: { settings: { format: ExportFormat } }
}

/** Leaves the file and something in between, like a real render. */
async function renderFiles({ dir, body }: RenderCall): Promise<string> {
  const file = path.join(dir, `export.${body.settings.format}`)

  await fs.writeFile(path.join(dir, 'live-0.txt'), 'x')
  await fs.writeFile(file, 'film')

  return file
}

async function tempFiles(): Promise<string[]> {
  const entries = await fs.readdir(path.join(root, 'tmp'), { recursive: true })

  return entries.filter((name) => {
    return path.extname(name) !== ''
  })
}

async function tempIds(): Promise<string[]> {
  return (await tempFiles()).map((name) => {
    return path.parse(name).name
  })
}

function start(format: ExportFormat): Promise<EditorExportJob> {
  const settings = { ...DEFAULT_EXPORT, format }

  return jobs.startExport({ project: project([clip({})]), settings, titles: [] })
}

async function ended(id: string): Promise<EditorExportJob> {
  return vi.waitFor(() => {
    const job = jobs.exportJob(id)

    expect(job.state).not.toBe('running')

    return job
  })
}

beforeEach(() => {
  mocks.render.mockReset().mockImplementation(renderFiles)
  mocks.publish.mockReset().mockResolvedValue('record')
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('export jobs', () => {
  it('leaves nothing behind after an MP4 or a failure', async () => {
    const done = await ended((await start('mp4')).id)

    expect(done).toMatchObject({ state: 'done', recordId: 'record' })

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await renderFiles(call)

      throw new Error('disk full')
    })

    const failed = await ended((await start('gif')).id)

    expect(failed).toMatchObject({ state: 'failed', error: 'disk full' })

    await vi.waitFor(async () => {
      expect(await tempFiles()).toEqual([])
    })
  })

  it('keeps only the newest files that can be saved again', async () => {
    const ids: string[] = []

    for (let index = 0; index < EDITOR_EXPORT_FILES_KEPT + 2; index += 1) {
      const { id } = await start('wav')

      await ended(id)
      ids.push(id)
    }

    const kept = ids.slice(-EDITOR_EXPORT_FILES_KEPT)

    await vi.waitFor(async () => {
      expect((await tempIds()).toSorted()).toEqual(kept.toSorted())
    })

    expect(() => {
      return jobs.exportJob(ids[0] ?? '')
    }).toThrow('Export not found')
  })

  it('ends a waiting export at once and never renders it', async () => {
    const gate = deferred<void>()

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await gate.promise

      return renderFiles(call)
    })

    const first = await start('mp4')
    const second = await start('mp4')

    expect(jobs.cancelExport(second.id).state).toBe('cancelled')
    gate.resolve()
    await ended(first.id)

    await start('mp4').then(({ id }) => {
      return ended(id)
    })

    expect(mocks.render).toHaveBeenCalledTimes(2)
    expect(jobs.exportJob(second.id).state).toBe('cancelled')
  })

  it('publishes nothing when the cancel comes with the last frame', async () => {
    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      const file = await renderFiles(call)

      jobs.cancelExport(path.basename(call.dir).replace('editor-', ''))

      return file
    })

    expect((await ended((await start('mp4')).id)).state).toBe('cancelled')
    expect(mocks.publish).not.toHaveBeenCalled()
  })

  it('finishes an export that is already on its way to History', async () => {
    const gate = deferred<string>()

    mocks.publish.mockReturnValueOnce(gate.promise)

    const { id } = await start('mp4')

    await vi.waitFor(() => {
      expect(mocks.publish).toHaveBeenCalled()
    })

    expect(jobs.cancelExport(id).state).toBe('running')
    gate.resolve('late')
    expect(await ended(id)).toMatchObject({ state: 'done', recordId: 'late' })
  })
})
