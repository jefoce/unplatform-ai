import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'upai-cleanup-'))

process.env.STORAGE_ROOT = root

const mocks = vi.hoisted(() => {
  return { remove: vi.fn() }
})

vi.mock('@/server/repos/generations', () => {
  return { listAllGenerations: vi.fn().mockResolvedValue([]) }
})

vi.mock('@/server/repos/images', () => {
  return { listAllImages: vi.fn().mockResolvedValue([]) }
})

vi.mock('@/server/repos/uploads', () => {
  return {
    getUpload: vi.fn().mockResolvedValue({ id: 'a' }),
    listUploads: vi.fn().mockResolvedValue([]),
  }
})

vi.mock('@/server/uploads/uploads', () => {
  return { removeUpload: mocks.remove }
})

const { removeUnreferencedUploads } = await import('@/server/uploads/upload-cleanup')

const dir = path.join(root, 'editor')

function diskError(code: string): Error {
  return Object.assign(new Error(code), { code })
}

async function writeProject(sourceRef: string): Promise<string> {
  const file = path.join(dir, `${randomUUID()}.json`)

  await fs.writeFile(file, JSON.stringify(project([clip({ sourceRef })])))

  return file
}

beforeEach(async () => {
  mocks.remove.mockReset()
  await fs.rm(dir, { recursive: true, force: true })
  await fs.mkdir(dir)
})

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('cleaning up an upload', () => {
  it('keeps it when a timeline uses it', async () => {
    await writeProject('uploads/a')
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('removes it when no timeline does, and when there is no timeline at all', async () => {
    await writeProject('uploads/other')
    await removeUnreferencedUploads(['a'])
    await fs.rm(dir, { recursive: true })
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).toHaveBeenCalledTimes(2)
  })

  it('keeps it when a project can not be parsed', async () => {
    await fs.writeFile(path.join(dir, `${randomUUID()}.json`), '{ broken')
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it.each(['EACCES', 'EIO'])('keeps it when the folder can not be listed (%s)', async (code) => {
    await writeProject('uploads/a')
    vi.spyOn(fs, 'readdir').mockRejectedValue(diskError(code))
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it.each(['EACCES', 'EIO'])('keeps it when a project can not be read (%s)', async (code) => {
    await writeProject('uploads/a')
    vi.spyOn(fs, 'stat').mockRejectedValue(diskError(code))
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('takes a project that was just deleted for gone', async () => {
    await writeProject('uploads/a')
    vi.spyOn(fs, 'stat').mockRejectedValue(diskError('ENOENT'))
    await removeUnreferencedUploads(['a'])

    expect(mocks.remove).toHaveBeenCalledTimes(1)
  })
})
