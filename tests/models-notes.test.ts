import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  manifestFromAssets,
  writeManifest,
  writeReleaseNote,
} from '../scripts/models/package-models.mjs'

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

describe('manifest rebuild', () => {
  it('fills every matching asset and reports orphans', () => {
    const source = {
      id: 'demo',
      role: 'upscale',
      tier: 'fast',
      resolved: true,
      revision: 'abc1234',
      repo: 'test/repo',
      commit: 'abc1234',
      files: [
        {
          path: 'onnx/model.onnx',
          url: 'https://example.com/model.onnx',
          bytes: 42,
          sha256: 'b'.repeat(64),
        },
      ],
      license: { id: 'MIT', url: 'https://example.com/LICENSE' },
    }

    const { models, unmatched } = manifestFromAssets({
      assets: [
        { name: 'demo-abc1234.tar.zst', size: 2048, digest: `sha256:${'a'.repeat(64)}` },
        { name: 'orphan-abc1234.tar.zst', size: 9, digest: null },
      ],
      sources: [source],
    })

    expect(models).toEqual([
      {
        id: 'demo',
        role: 'upscale',
        tier: 'fast',
        revision: 'abc1234',
        source: { repo: 'test/repo', commit: 'abc1234' },
        archive: 'demo-abc1234.tar.zst',
        bytes: 2048,
        sha256: 'a'.repeat(64),
        license: 'MIT',
        files: [{ name: 'model.onnx', bytes: 42, sha256: 'b'.repeat(64) }],
      },
    ])

    expect(unmatched).toEqual(['orphan-abc1234.tar.zst'])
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
    const lines = notes.split('\n')

    expect(lines[0]).toBe('Model archives for the built-in tools, tag `models-v1`.')

    expect(
      lines.some((line) => {
        return line.startsWith('# ')
      }),
    ).toBe(false)

    expect(notes).toContain(
      '| realesr-x4v3 | abc1234 | fast | upscale | realesr-x4v3-abc1234.tar.zst 2.0 MB (2097152 bytes) | MIT |',
    )

    expect(notes).toContain(
      '| u2net | abc1234 | fast | matting | u2net-abc1234.tar.zst 2.0 MB (2097152 bytes) | MIT |',
    )
  })
})
