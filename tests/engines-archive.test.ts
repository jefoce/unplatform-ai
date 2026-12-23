import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CUDA_PROVIDER_FILES } from '@/core/engines/engine-pack'
import { extractEnginePackArchive } from '@/server/engines/archive'

import { buildTar } from './helpers/model-archive'

const PREFIX = 'onnxruntime-linux-x64-gpu_cuda12-1.31.1'
const CUDA_FILE = CUDA_PROVIDER_FILES[0]
const SHARED_FILE = CUDA_PROVIDER_FILES[1]

let root: string

async function writeArchive(entries: Parameters<typeof buildTar>[0]): Promise<string> {
  const file = path.join(root, 'archive.tgz')

  await fs.writeFile(file, gzipSync(buildTar(entries)))

  return file
}

async function extract(entries: Parameters<typeof buildTar>[0], maxExtractedBytes?: number) {
  const archivePath = await writeArchive(entries)
  const destDir = path.join(root, 'out')

  await fs.mkdir(destDir, { recursive: true })

  await extractEnginePackArchive({
    archivePath,
    destDir,
    files: CUDA_PROVIDER_FILES,
    maxExtractedBytes,
  })

  return destDir
}

function validEntries() {
  return [
    { name: `${PREFIX}/`, type: '5' },
    { name: `${PREFIX}/LICENSE`, body: 'MIT' },
    { name: `${PREFIX}/lib/${CUDA_FILE}`, body: 'cuda-provider' },
    { name: `${PREFIX}/lib/${SHARED_FILE}`, body: 'shared-provider' },
  ]
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'engines-archive-'))
})

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('engine pack archive', () => {
  it('extracts only the required provider files flat with mode 755 on POSIX', async () => {
    const destDir = await extract(validEntries())
    const names = (await fs.readdir(destDir)).sort()
    const cuda = await fs.stat(path.join(destDir, CUDA_FILE))
    const shared = await fs.stat(path.join(destDir, SHARED_FILE))

    expect(names).toEqual([CUDA_FILE, SHARED_FILE])
    expect(await fs.readFile(path.join(destDir, CUDA_FILE), 'utf8')).toBe('cuda-provider')
    expect(await fs.readFile(path.join(destDir, SHARED_FILE), 'utf8')).toBe('shared-provider')
    expect(cuda.isFile()).toBe(true)
    expect(shared.isFile()).toBe(true)

    if (process.platform !== 'win32') {
      expect(cuda.mode & 0o777).toBe(0o755)
      expect(shared.mode & 0o777).toBe(0o755)
    }
  })

  it('skips chmod on win32', async () => {
    const original = Object.getOwnPropertyDescriptor(process, 'platform')

    if (!original) {
      throw new Error('process.platform has no descriptor')
    }

    const chmod = vi.spyOn(fs, 'chmod')

    Object.defineProperty(process, 'platform', { value: 'win32', configurable: true })

    try {
      await extract(validEntries())
      expect(chmod).not.toHaveBeenCalled()
    } finally {
      chmod.mockRestore()
      Object.defineProperty(process, 'platform', original)
    }
  })

  it('rejects absolute and parent path entries', async () => {
    await expect(
      extract([...validEntries(), { name: '/etc/evil.so', body: 'evil' }]),
    ).rejects.toThrow('unsafe path')

    await expect(
      extract([...validEntries(), { name: '../evil.so', body: 'evil' }]),
    ).rejects.toThrow('unsafe path')

    await expect(
      extract([...validEntries(), { name: `${PREFIX}/../../evil.so`, body: 'evil' }]),
    ).rejects.toThrow('unsafe path')
  })

  it('rejects duplicate required files', async () => {
    await expect(
      extract([...validEntries(), { name: `${PREFIX}/other/${CUDA_FILE}`, body: 'duplicate' }]),
    ).rejects.toThrow(/duplicate/i)
  })

  it('rejects archives that are missing a required file', async () => {
    const entries = validEntries().filter((entry) => {
      return !entry.name.endsWith(CUDA_FILE)
    })

    await expect(extract(entries)).rejects.toThrow(`missing ${CUDA_FILE}`)
  })

  it('rejects archives that expand past the size limit', async () => {
    await expect(extract(validEntries(), 10)).rejects.toThrow(/limit/i)
  })

  it('rejects containers that are not gzip', async () => {
    const file = path.join(root, 'bad.tgz')

    await fs.writeFile(file, 'not gzip')
    await fs.mkdir(path.join(root, 'bad-out'))

    await expect(
      extractEnginePackArchive({
        archivePath: file,
        destDir: path.join(root, 'bad-out'),
        files: CUDA_PROVIDER_FILES,
      }),
    ).rejects.toThrow(/gzip|archive/i)
  })
})

describe('engine pack archive links', () => {
  it('skips the version links the ONNX Runtime archive ships', async () => {
    const destDir = await extract([
      { name: `${PREFIX}/lib/libonnxruntime.so`, type: '2' },
      ...validEntries(),
      { name: `${PREFIX}/lib/libonnxruntime.so.1`, type: '2' },
      { name: `${PREFIX}/lib/hard.so`, type: '1' },
    ])

    expect((await fs.readdir(destDir)).sort()).toEqual([CUDA_FILE, SHARED_FILE])
  })

  it.each(['1', '2'])('rejects a type %s link in place of a required file', async (type) => {
    const entries = validEntries().filter((entry) => {
      return !entry.name.endsWith(CUDA_FILE)
    })

    await expect(
      extract([...entries, { name: `${PREFIX}/lib/${CUDA_FILE}`, type }]),
    ).rejects.toThrow('link')
  })

  it('rejects a link with an unsafe path', async () => {
    await expect(extract([...validEntries(), { name: '../evil.so', type: '2' }])).rejects.toThrow(
      'unsafe path',
    )
  })
})
