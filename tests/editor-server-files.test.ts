import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { EDITOR_TITLE_MAX_EDGE } from '@/core/editor/limits'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-editor-files-'))

process.env.STORAGE_ROOT = root

const mocks = vi.hoisted(() => {
  return { saveGeneration: vi.fn(), staged: vi.fn(), uploads: vi.fn(), remove: vi.fn() }
})

vi.mock('@/server/repos/generations', () => {
  return { saveGeneration: mocks.saveGeneration, listActiveGenerations: vi.fn() }
})

vi.mock('@/server/repos/uploads', () => {
  return { listUploads: mocks.uploads }
})

vi.mock('@/server/uploads/upload-staged', () => {
  return { createStagedUpload: mocks.staged }
})

vi.mock('@/server/uploads/upload-cleanup', () => {
  return { removeUnreferencedUploads: mocks.remove }
})

vi.mock('@/server/fs/media-ref', async (original) => {
  return {
    ...(await original<object>()),
    resolveMediaRef: () => {
      return { absolutePath: import.meta.filename }
    },
  }
})

vi.mock('@/server/editor/source-probe', () => {
  return { probeSource: vi.fn().mockResolvedValue({ hasAudio: true }) }
})

vi.mock('@/server/media/ffmpeg', () => {
  return {
    execFfmpeg: vi.fn(),
    runFfmpeg: ({ args }: { args: string[] }) => {
      return fs.writeFile(args.at(-1) ?? '', Buffer.alloc(44 + 4 * 1000))
    },
  }
})

vi.mock('@/server/tools/split-sound/engine', () => {
  return { withSplitter: vi.fn() }
})

const { saveExportToHistory } = await import('@/server/editor/export')
const { saveEditorProject } = await import('@/server/editor/projects')
const { projectsUsing } = await import('@/server/editor/source-uses')
const { splitSound } = await import('@/server/editor/split-sound')
const { saveTitlePicture } = await import('@/server/editor/title-pictures')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.uploads.mockResolvedValue([])
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

async function publish(): Promise<string> {
  const file = path.join(root, 'export.mp4')

  await fs.writeFile(file, 'film')

  return saveExportToHistory({ project: project([clip({})]), hasSound: true, file })
}

describe('an MP4 on its way to History', () => {
  it('is marked as made on this computer', async () => {
    await publish()

    expect(mocks.saveGeneration.mock.calls[0]?.[0]).toMatchObject({ source: { local: true } })
  })

  it('leaves no file without a record', async () => {
    const before = await fs.readdir(path.join(root, 'videos'))

    mocks.saveGeneration.mockRejectedValueOnce(new Error('disk full'))
    await expect(publish()).rejects.toThrow('disk full')

    expect(await fs.readdir(path.join(root, 'videos'))).toEqual(before)
  })
})

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(64)

  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  bytes.write('IHDR', 12, 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)

  return bytes
}

describe('title pictures', () => {
  it('stores only pictures the editor could have drawn', async () => {
    await expect(saveTitlePicture(Buffer.from('<svg/>'.repeat(20)))).rejects.toThrow('PNG')
    await expect(saveTitlePicture(png(EDITOR_TITLE_MAX_EDGE + 1, 10))).rejects.toThrow('pixels')
    await expect(saveTitlePicture(png(0, 10))).rejects.toThrow('pixels')
    expect(await saveTitlePicture(png(800, 100))).toMatch(/^[0-9a-f]{40}$/)

    expect(await fs.readdir(path.join(root, 'tmp', 'editor-titles'))).toHaveLength(1)
  })
})

describe('projects that use an upload', () => {
  const query = { uploadIds: ['a'], recordIds: [] }

  it('are named, and an unreadable project is not passed over in silence', async () => {
    mocks.uploads.mockResolvedValue([{ id: 'a' }])
    await saveEditorProject({ ...project([clip({})]), name: 'Trip' })
    expect(await projectsUsing(query)).toEqual({ projects: ['Trip'], isComplete: true })

    await fs.writeFile(path.join(root, 'editor', `${randomUUID()}.json`), '{ broken')
    expect(await projectsUsing(query)).toEqual({ projects: ['Trip'], isComplete: false })
  })
})

describe('parts of a split sound', () => {
  const body = { kind: 'song', fromSec: 0, lengthSec: 0.01, name: 'x' } as const

  function split(signal: AbortSignal): Promise<unknown> {
    return splitSound('uploads/a', { body, signal, onProgress: vi.fn() })
  }

  it('are all taken back when one can not be saved, but known files stay', async () => {
    // Somebody else added the same bytes while the split was running.
    mocks.staged
      .mockResolvedValueOnce({ upload: { id: 'known' }, isNew: false })
      .mockResolvedValueOnce({ upload: { id: 'second' }, isNew: true })
      .mockRejectedValueOnce(new Error('disk full'))

    await expect(split(new AbortController().signal)).rejects.toThrow('disk full')
    expect(mocks.remove).toHaveBeenCalledWith(['second'])
  })

  it('are taken back when the person cancels between two of them', async () => {
    const controller = new AbortController()

    mocks.staged.mockImplementation(async () => {
      controller.abort()

      return { upload: { id: 'first' }, isNew: true }
    })

    await expect(split(controller.signal)).rejects.toThrow()
    expect(mocks.staged).toHaveBeenCalledTimes(1)
    expect(mocks.remove).toHaveBeenCalledWith(['first'])
  })
})
