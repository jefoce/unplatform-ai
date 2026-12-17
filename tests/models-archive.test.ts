import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { extractArchive, parseTar } from '@/server/models/archive'
import { listBuiltinModels } from '@/server/models/manifest'

import { buildModelArchive, buildTar } from './helpers/model-archive'

let workDir = ''

beforeAll(async () => {
  workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'models-archive-'))
})

afterAll(async () => {
  await fs.rm(workDir, { recursive: true, force: true })
})

describe('parseTar', () => {
  it('reads regular files at the archive root', () => {
    const tar = buildTar([
      { name: 'model.onnx', body: 'weights' },
      { name: 'LICENSE', body: 'MIT\n' },
    ])

    expect(
      parseTar(tar).map((entry) => {
        return entry.name
      }),
    ).toEqual(['LICENSE', 'model.onnx'])
  })

  it.each([
    ['../escape', '0'],
    ['/absolute', '0'],
    ['nested/file', '0'],
    ['..', '0'],
  ])('rejects the path %s', (name, type) => {
    const tar = buildTar([{ name, type }])

    expect(() => {
      return parseTar(tar)
    }).toThrow(/archive root|escapes the root/u)
  })

  it('rejects a symlink entry', () => {
    const tar = buildTar([{ name: 'link', type: '2' }])

    expect(() => {
      return parseTar(tar)
    }).toThrow(/not a regular file/u)
  })

  it('rejects a directory entry', () => {
    const tar = buildTar([{ name: 'folder', type: '5' }])

    expect(() => {
      return parseTar(tar)
    }).toThrow(/not a regular file/u)
  })
})

describe('extractArchive', () => {
  it('writes every root file into the target directory', async () => {
    const { archive } = buildModelArchive([
      { name: 'model.onnx', body: 'weights' },
      { name: 'LICENSE', body: 'MIT\n' },
    ])

    const archivePath = path.join(workDir, 'model.tar.zst')
    const destDir = path.join(workDir, 'model')

    await fs.writeFile(archivePath, archive)

    const names = await extractArchive({ archivePath, destDir, extractedBytes: 11 })

    expect(names).toEqual(['LICENSE', 'model.onnx'])
    expect(await fs.readFile(path.join(destDir, 'model.onnx'), 'utf8')).toBe('weights')
    expect(await fs.readFile(path.join(destDir, 'LICENSE'), 'utf8')).toBe('MIT\n')
  })

  it('refuses an archive that expands past its declared size', async () => {
    const { archive } = buildModelArchive([{ name: 'model.onnx', body: 'x'.repeat(1_000_000) }])

    const archivePath = path.join(workDir, 'bomb.tar.zst')
    const destDir = path.join(workDir, 'bomb')

    await fs.writeFile(archivePath, archive)

    await expect(extractArchive({ archivePath, destDir, extractedBytes: 1024 })).rejects.toThrow(
      /could not be decompressed|declared size/u,
    )
  })

  it('extracts every manifest model at its declared size', async () => {
    for (const model of listBuiltinModels()) {
      const body = Buffer.alloc(model.extractedBytes)
      const { archive } = buildModelArchive([{ name: 'model.onnx', body }])
      const archivePath = path.join(workDir, `${model.id}.tar.zst`)
      const destDir = path.join(workDir, model.id)

      await fs.writeFile(archivePath, archive)

      const names = await extractArchive({
        archivePath,
        destDir,
        extractedBytes: model.extractedBytes,
      })

      expect(names).toEqual(['model.onnx'])

      const stat = await fs.stat(path.join(destDir, 'model.onnx'))

      expect(stat.size).toBe(model.extractedBytes)
    }
  }, 180_000)
})
