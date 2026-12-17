import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { packageModel, validateSources } from '../scripts/models/package-models.mjs'

interface SourceFile {
  path: string
  url: string
  bytes: number
  sha256: string
}

interface TestSource {
  id: string
  role: string
  tier?: string
  revision: string
  repo: string
  commit: string
  resolved: boolean
  files: SourceFile[]
  license: { id: string; url: string }
}

interface SourceParams {
  body: Buffer
  id: string
  role: string
  tier?: string
}

const roots: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'models-tier-'))

  roots.push(dir)

  return dir
}

function makeSource(params: SourceParams): TestSource {
  const { body, id, role, tier } = params

  return {
    id,
    role,
    tier,
    revision: 'abc1234',
    repo: 'test/repo',
    commit: 'abc1234',
    resolved: true,
    files: [
      {
        path: 'model.onnx',
        url: 'https://example.com/model.onnx',
        bytes: body.byteLength,
        sha256: createHash('sha256').update(body).digest('hex'),
      },
    ],
    license: { id: 'MIT', url: 'https://example.com/LICENSE' },
  }
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('tier rules', () => {
  it('validates and packs a face_detect source without a tier', async () => {
    const root = tempDir()
    const filesDir = path.join(root, 'files')
    const outDir = path.join(root, 'dist')
    const body = Buffer.from('yunet model')
    const source = makeSource({ body, id: 'yunet', role: 'face_detect' })

    fs.mkdirSync(filesDir, { recursive: true })
    fs.writeFileSync(path.join(filesDir, 'model.onnx'), body)
    fs.writeFileSync(path.join(filesDir, 'LICENSE'), 'MIT\n')

    expect(() => {
      validateSources([source])
    }).not.toThrow()

    const result = await packageModel({ source, filesDir, outDir })

    expect('tier' in result.manifest).toBe(false)
  })

  it('rejects a matting source without a tier', () => {
    const source = makeSource({ body: Buffer.from('matting'), id: 'u2net', role: 'matting' })

    expect(() => {
      validateSources([source])
    }).toThrow('u2net needs tier')
  })

  it('validates a restore source with a tier', () => {
    const source = makeSource({
      body: Buffer.from('restore'),
      id: 'gfpgan-1-4',
      role: 'restore',
      tier: 'faces',
    })

    expect(() => {
      validateSources([source])
    }).not.toThrow()
  })
})
