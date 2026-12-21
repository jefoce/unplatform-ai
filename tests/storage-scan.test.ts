import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ScanModule from '@/server/services/storage-scan'

const ROOT = path.join(os.tmpdir(), `storage-scan-${process.pid}-${Date.now()}`)

let scan: typeof ScanModule

async function putFile(relativePath: string, body: string): Promise<string> {
  const file = path.join(ROOT, relativePath)

  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, body)

  return file
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  scan = await import('@/server/services/storage-scan')
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('storage scan engines', () => {
  it('totals installed engine packs and skips cache and temp folders', async () => {
    await putFile('engines/onnxruntime-cuda/1.31.1/libonnxruntime_providers_cuda.so', 'cuda')
    await putFile('engines/onnxruntime-cuda/1.31.1/libonnxruntime_providers_shared.so', 'shared')
    await putFile('engines/.cache/onnxruntime-cuda/1.31.1/archive.tgz.part', 'partial')

    await putFile(
      'engines/onnxruntime-cuda/.1.31.1.tmp-temp/libonnxruntime_providers_cuda.so',
      'tmp',
    )

    const result = await scan.scanStorage()

    expect(result.engines).toEqual({ files: 2, bytes: 10 })
  })
})

describe('storage scan', () => {
  it('totals models, edit stacks and caches without writing', async () => {
    await fs.rm(path.join(ROOT, 'engines'), { recursive: true, force: true })
    const model = await putFile('models/realesr/abc/model.onnx', 'abcd')
    const edit = await putFile('edits/stack-1/mask.png', 'abc')
    const edit2 = await putFile('edits/stack-1/source.png', 'de')
    const thumb = await putFile('.cache/thumbs/a.webp', '1234')
    const compat = await putFile('.cache/compat/b.webp', '12')

    const before = await Promise.all(
      [model, edit, edit2, thumb, compat].map((file) => {
        return fs.stat(file)
      }),
    )

    const result = await scan.scanStorage()

    expect(result.models).toEqual({ files: 1, bytes: 4 })
    expect(result.edits).toEqual({ files: 2, bytes: 5 })
    expect(result.caches).toEqual({ files: 2, bytes: 6 })
    expect(result.engines).toEqual({ files: 0, bytes: 0 })

    expect(result.cacheEntries).toEqual([
      { name: 'compat', files: 1, bytes: 2 },
      { name: 'thumbs', files: 1, bytes: 4 },
    ])

    const after = await Promise.all(
      [model, edit, edit2, thumb, compat].map((file) => {
        return fs.stat(file)
      }),
    )

    expect(
      after.map((stats) => {
        return stats.mtimeMs
      }),
    ).toEqual(
      before.map((stats) => {
        return stats.mtimeMs
      }),
    )
  })

  it('skips symlinked cache folders', async () => {
    await fs.symlink(path.join(ROOT, 'edits'), path.join(ROOT, '.cache', 'linked'))

    const result = await scan.scanStorage()

    const names = result.cacheEntries.map((entry) => {
      return entry.name
    })

    expect(names).not.toContain('linked')
  })

  it('reports zero when the folders are missing', async () => {
    await fs.rm(path.join(ROOT, 'models'), { recursive: true, force: true })
    await fs.rm(path.join(ROOT, 'edits'), { recursive: true, force: true })
    await fs.rm(path.join(ROOT, 'engines'), { recursive: true, force: true })
    await fs.rm(path.join(ROOT, '.cache'), { recursive: true, force: true })

    const result = await scan.scanStorage()

    expect(result.models).toEqual({ files: 0, bytes: 0 })
    expect(result.edits).toEqual({ files: 0, bytes: 0 })
    expect(result.caches).toEqual({ files: 0, bytes: 0 })
    expect(result.engines).toEqual({ files: 0, bytes: 0 })
    expect(result.cacheEntries).toEqual([])
    expect(result.unreadableRecords).toBe(0)
  })

  it('scans the UNPLATFORM_MODELS_DIR override', async () => {
    const override = path.join(ROOT, 'override-models')
    const previous = process.env.UNPLATFORM_MODELS_DIR

    await fs.mkdir(override, { recursive: true })
    await fs.writeFile(path.join(override, 'old.onnx'), 'abc')
    process.env.UNPLATFORM_MODELS_DIR = override

    try {
      const result = await scan.scanStorage()

      expect(result.models).toEqual({ files: 1, bytes: 3 })
    } finally {
      if (isNil(previous)) {
        delete process.env.UNPLATFORM_MODELS_DIR
      } else {
        process.env.UNPLATFORM_MODELS_DIR = previous
      }
    }
  })
})

async function clearRecordDirs(): Promise<void> {
  for (const dir of ['videos', 'images', 'tools', 'uploads', 'edits']) {
    await fs.rm(path.join(ROOT, dir), { recursive: true, force: true })
  }
}

describe('unreadable records', () => {
  beforeEach(clearRecordDirs)

  it('counts unreadable records per kind and leaves their files in place', async () => {
    const videoFile = await putFile(`videos/${randomUUID()}.json`, '{"broken"')
    const imageFile = await putFile(`images/${randomUUID()}.json`, JSON.stringify({}))
    const toolFile = await putFile(`tools/${randomUUID()}.json`, '{"broken"')
    const uploadFile = await putFile(`uploads/${randomUUID()}.json`, '{"broken"')
    const editFile = await putFile(`edits/${randomUUID()}/stack.json`, JSON.stringify({}))

    const validUpload = await fs.readFile(
      path.join(process.cwd(), 'tests/fixtures/uploads/item.json'),
      'utf8',
    )

    const validFile = await putFile(
      'uploads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json',
      validUpload,
    )

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const result = await scan.scanStorage()

      expect(result.unreadableRecords).toBe(5)
      expect(result.unreadableVideos).toBe(1)
      expect(result.unreadableImages).toBe(1)
      expect(result.unreadableTools).toBe(1)
      expect(result.unreadableUploads).toBe(1)
      expect(result.unreadableEditStacks).toBe(1)
      expect(await fs.readFile(videoFile, 'utf8')).toBe('{"broken"')
      expect(await fs.readFile(imageFile, 'utf8')).toBe('{}')
      expect(await fs.readFile(toolFile, 'utf8')).toBe('{"broken"')
      expect(await fs.readFile(uploadFile, 'utf8')).toBe('{"broken"')
      expect(await fs.readFile(editFile, 'utf8')).toBe('{}')
      expect(await fs.readFile(validFile, 'utf8')).toBe(validUpload)
    } finally {
      warn.mockRestore()
    }
  })
})

describe('unreadable record filtering', () => {
  beforeEach(clearRecordDirs)

  it('ignores side files and non-record names when counting uploads', async () => {
    const recordId = randomUUID()

    const validUpload = await fs.readFile(
      path.join(process.cwd(), 'tests/fixtures/uploads/item.json'),
      'utf8',
    )

    await putFile(`uploads/${recordId}.encoded-1.json`, '{"broken"')
    await putFile(`uploads/${recordId}.opaque.json`, 'true')
    await putFile(`uploads/${recordId}.json.tmp-temp`, '{"broken"')
    await putFile('uploads/notes.json', '{"broken"')
    await putFile('uploads/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.json', validUpload)
    await putFile('edits/not-a-uuid/stack.json', '{"broken"')

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const result = await scan.scanStorage()

      expect(result.unreadableRecords).toBe(0)
      expect(result.unreadableUploads).toBe(0)
      expect(result.unreadableEditStacks).toBe(0)
      expect(warn).not.toHaveBeenCalled()
    } finally {
      warn.mockRestore()
    }
  })

  it('counts a broken uuid upload record as one', async () => {
    const uploadFile = await putFile(`uploads/${randomUUID()}.json`, '{"broken"')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const result = await scan.scanStorage()

      expect(result.unreadableRecords).toBe(1)
      expect(result.unreadableUploads).toBe(1)
      expect(await fs.readFile(uploadFile, 'utf8')).toBe('{"broken"')
    } finally {
      warn.mockRestore()
    }
  })

  it('reports each kind count separately in a mix', async () => {
    await putFile(`images/${randomUUID()}.json`, '{"broken"')
    await putFile(`images/${randomUUID()}.json`, '{"broken"')
    await putFile(`images/${randomUUID()}.json`, '{"broken"')
    await putFile(`videos/${randomUUID()}.json`, '{"broken"')
    await putFile(`tools/${randomUUID()}.json`, '{"broken"')

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    try {
      const result = await scan.scanStorage()

      expect(result.unreadableRecords).toBe(5)
      expect(result.unreadableImages).toBe(3)
      expect(result.unreadableVideos).toBe(1)
      expect(result.unreadableTools).toBe(1)
      expect(result.unreadableUploads).toBe(0)
      expect(result.unreadableEditStacks).toBe(0)
    } finally {
      warn.mockRestore()
    }
  })
})
