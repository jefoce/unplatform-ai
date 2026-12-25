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
  return { render: vi.fn() }
})

vi.mock('@/server/editor/export', () => {
  return {
    assertExportable: vi.fn(),
    renderProject: mocks.render,
  }
})

const jobs = await import('@/server/editor/export-jobs')
const { fileStamp } = await import('@/server/fs/file-stamp')
const { rememberExportPath } = await import('@/server/services/export-tokens')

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

function start(format: ExportFormat, savePath: string | null = null): Promise<EditorExportJob> {
  const settings = { ...DEFAULT_EXPORT, format }

  return jobs.startExport({ project: project([clip({})]), settings, titles: [], savePath })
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
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('export jobs', () => {
  it('keeps a finished MP4 for the save dialog and leaves no History item', async () => {
    const { id } = await start('mp4')

    expect(await ended(id)).toMatchObject({ state: 'done', percent: 100 })
    expect(await fs.readFile(jobs.exportFile(id).file, 'utf8')).toBe('film')
    expect(jobs.exportFile(id).name).toBe('Test.mp4')
    expect(await fs.readdir(root)).toEqual(['tmp'])
  })

  it('leaves nothing behind after a failure', async () => {
    const before = await tempFiles()

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await renderFiles(call)

      throw new Error('disk full')
    })

    const failed = await ended((await start('gif')).id)

    expect(failed).toMatchObject({ state: 'failed', error: 'disk full' })

    await vi.waitFor(async () => {
      expect(await tempFiles()).toEqual(before)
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

  it('keeps no file when the cancel comes with the last frame', async () => {
    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      const file = await renderFiles(call)

      jobs.cancelExport(path.basename(call.dir).replace('editor-', ''))

      return file
    })

    const { id } = await start('mp4')

    expect((await ended(id)).state).toBe('cancelled')
    expect(await tempIds()).not.toContain(id)
  })
})

describe('the place of an export', () => {
  it('saves the file at the picked place by itself', async () => {
    const target = path.join(root, 'picked.gif')

    rememberExportPath(target)

    const { id } = await start('gif', target)

    expect(await ended(id)).toMatchObject({ state: 'done', isSaved: true, error: null })
    expect(await fs.readFile(target, 'utf8')).toBe('film')
    expect(await tempIds()).not.toContain(id)
    await fs.rm(target)
  })

  it('renders nothing for a place no dialog returned', async () => {
    await expect(start('gif', path.join(root, 'mine.gif'))).rejects.toThrow('Pick the place')
    await expect(start('gif', path.join(root, 'mine.txt'))).rejects.toThrow('Only .gif')
    expect(mocks.render).not.toHaveBeenCalled()
  })

  it('keeps the film when its place is gone, and saves it at another one', async () => {
    const folder = path.join(root, 'usb')
    const target = path.join(root, 'second.gif')

    await fs.mkdir(folder)
    rememberExportPath(path.join(folder, 'film.gif'))

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await fs.rm(folder, { recursive: true })

      return renderFiles(call)
    })

    const { id } = await start('gif', path.join(folder, 'film.gif'))
    const job = await ended(id)

    expect(job).toMatchObject({ state: 'done', isSaved: false })
    expect(job.error).toContain('cannot write')

    rememberExportPath(target)
    expect(await jobs.saveExportFile(id, target)).toMatchObject({ isSaved: true, error: null })
    expect(await fs.readFile(target, 'utf8')).toBe('film')
    await fs.rm(target)
  })

  it('never replaces a file that came there during the render', async () => {
    const target = path.join(root, 'late.gif')

    rememberExportPath(target)

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await fs.writeFile(target, 'other work')

      return renderFiles(call)
    })

    const { id } = await start('gif', target)
    const job = await ended(id)

    expect(job).toMatchObject({ isSaved: false })
    expect(job.error).toContain('Another late.gif')
    expect(await fs.readFile(target, 'utf8')).toBe('other work')

    // Picked again, and this time the dialog has asked about the file.
    rememberExportPath(target, await fileStamp(target))
    expect(await jobs.saveExportFile(id, target)).toMatchObject({ isSaved: true })
    expect(await fs.readFile(target, 'utf8')).toBe('film')
    await fs.rm(target)
  })

  it('replaces the file the person agreed to, but not a changed one', async () => {
    const target = path.join(root, 'old.gif')

    await fs.writeFile(target, 'old')
    rememberExportPath(target, await fileStamp(target))
    expect(await ended((await start('gif', target)).id)).toMatchObject({ isSaved: true })
    expect(await fs.readFile(target, 'utf8')).toBe('film')

    rememberExportPath(target, await fileStamp(target))

    mocks.render.mockImplementationOnce(async (call: RenderCall) => {
      await fs.writeFile(target, 'edited since')

      return renderFiles(call)
    })

    expect(await ended((await start('gif', target)).id)).toMatchObject({ isSaved: false })
    expect(await fs.readFile(target, 'utf8')).toBe('edited since')
    await fs.rm(target)
  })
})
