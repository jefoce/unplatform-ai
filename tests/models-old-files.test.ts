import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { findBuiltinModel } from '@/server/models/manifest'
import {
  listOldModelFiles,
  migrateOldModelFolders,
  removeOldModelFile,
} from '@/server/models/old-files'

const root = path.join(os.tmpdir(), `upai-old-files-${process.pid}`)
const previous = process.env.UNPLATFORM_MODELS_DIR

async function writeMarker(dir: string, sha: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })

  await fs.writeFile(
    path.join(dir, '.installed.json'),
    JSON.stringify({
      archiveSha256: sha,
      bytes: 1,
      license: 'MIT',
      installedAt: new Date(0).toISOString(),
    }),
  )
}

beforeEach(async () => {
  process.env.UNPLATFORM_MODELS_DIR = root
  await fs.rm(root, { recursive: true, force: true })
  await fs.mkdir(root, { recursive: true })
})

afterEach(async () => {
  if (previous === undefined) {
    delete process.env.UNPLATFORM_MODELS_DIR
  } else {
    process.env.UNPLATFORM_MODELS_DIR = previous
  }

  await fs.rm(root, { recursive: true, force: true })
})

describe('old model folders', () => {
  it('renames an old folder whose marker matches the current model', async () => {
    const model = findBuiltinModel('realesr-x4v3')

    expect(model).toBeDefined()

    await writeMarker(path.join(root, 'realesr-general-x4v3'), model?.archiveSha256 ?? '')

    await migrateOldModelFolders()

    const names = await fs.readdir(root)

    expect(names).toContain('realesr-x4v3')
    expect(names).not.toContain('realesr-general-x4v3')
  })

  it('keeps an old folder whose marker does not match and lists its size', async () => {
    const model = findBuiltinModel('sam2-tiny')

    await fs.mkdir(path.join(root, 'sam2.1-hiera-tiny'), { recursive: true })
    await fs.writeFile(path.join(root, 'sam2.1-hiera-tiny', 'model.onnx'), Buffer.alloc(64))

    await migrateOldModelFolders()

    const files = await listOldModelFiles()

    expect(files).toContainEqual({ id: 'sam2.1-hiera-tiny', bytes: 64 })

    const hasCurrent = files.some((file) => {
      return file.id === (model?.id ?? '')
    })

    expect(hasCurrent).toBe(false)
  })

  it('lists a retired model and removes it only on request', async () => {
    await fs.mkdir(path.join(root, 'rmbg-1.4'), { recursive: true })
    await fs.writeFile(path.join(root, 'rmbg-1.4', 'model.onnx'), Buffer.alloc(32))
    await fs.mkdir(path.join(root, 'u2net'), { recursive: true })

    await expect(listOldModelFiles()).resolves.toContainEqual({ id: 'rmbg-1.4', bytes: 32 })

    await removeOldModelFile('rmbg-1.4')

    await expect(fs.stat(path.join(root, 'rmbg-1.4'))).rejects.toThrow()
    await expect(removeOldModelFile('u2net')).rejects.toThrow()
  })

  it('adopts a backup left by an interrupted install', async () => {
    const model = findBuiltinModel('realesr-x4v3')
    const backup = path.join(root, `.realesr-x4v3.old-7f1c0b2e-0000-4000-8000-000000000000`)

    await writeMarker(backup, model?.archiveSha256 ?? '')
    await fs.writeFile(path.join(backup, 'model.onnx'), Buffer.alloc(16))

    await migrateOldModelFolders()

    const files = await fs.readdir(path.join(root, 'realesr-x4v3'))

    expect(files).toContain('model.onnx')
    await expect(fs.stat(backup)).rejects.toThrow()
  })

  it('ignores a dot staging folder when listing and removing', async () => {
    const staging = path.join(root, '.sam2.1-hiera-tiny.tmp-7f1c0b2e-0000-4000-8000-000000000000')

    await fs.mkdir(staging, { recursive: true })
    await fs.writeFile(path.join(staging, 'model.onnx'), Buffer.alloc(8))

    const files = await listOldModelFiles()

    expect(
      files.some((file) => {
        return file.id.startsWith('.')
      }),
    ).toBe(false)

    await expect(removeOldModelFile(path.basename(staging))).rejects.toThrow()
    await expect(fs.stat(staging)).resolves.toBeDefined()
  })
})
