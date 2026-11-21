import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { writeManifest, writeReleaseNote } from '../scripts/models/package-models.mjs'

const roots: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'models-notes-'))

  roots.push(dir)

  return dir
}

function makeManifest(id: string, role: string, tier: string) {
  return {
    id,
    role,
    tier,
    revision: 'abc1234',
    source: { repo: 'test/repo', commit: 'abc1234' },
    archive: `${id}-abc1234.tar.zst`,
    bytes: 2 * 1024 * 1024,
    sha256: 'a'.repeat(64),
    license: 'MIT',
    files: [{ name: 'model.onnx', bytes: 4, sha256: 'b'.repeat(64) }],
  }
}

afterEach(() => {
  for (const dir of roots.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

describe('manifest merge', () => {
  it('keeps models from an earlier incremental run', async () => {
    const outDir = path.join(tempDir(), 'dist')

    await writeManifest({
      outDir,
      tag: 'models-v1',
      models: [makeManifest('realesr-x4v3', 'upscale', 'fast')],
    })

    const target = await writeManifest({
      outDir,
      tag: 'models-v1',
      models: [makeManifest('u2net', 'matting', 'fast')],
    })

    const data = JSON.parse(fs.readFileSync(target, 'utf8'))

    const ids = data.models.map((model: { id: string }) => {
      return model.id
    })

    expect(ids).toEqual(['realesr-x4v3', 'u2net'])
  })
})

describe('release notes', () => {
  it('lists every manifest model with its fields', async () => {
    const outDir = path.join(tempDir(), 'dist')

    const target = await writeReleaseNote({
      outDir,
      tag: 'models-v1',
      models: [
        makeManifest('realesr-x4v3', 'upscale', 'fast'),
        makeManifest('u2net', 'matting', 'fast'),
      ],
    })

    const notes = fs.readFileSync(target, 'utf8')

    expect(notes).toContain(
      '| realesr-x4v3 | abc1234 | fast | upscale | realesr-x4v3-abc1234.tar.zst 2.0 MB (2097152 bytes) | MIT |',
    )

    expect(notes).toContain(
      '| u2net | abc1234 | fast | matting | u2net-abc1234.tar.zst 2.0 MB (2097152 bytes) | MIT |',
    )
  })
})
