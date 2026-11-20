import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

import { afterEach, describe, expect, it } from 'vitest'

import {
  buildTar,
  discoverModels,
  downloadFile,
  packageModel,
  parseArgs,
  writeManifest,
} from '../scripts/models/package-models.mjs'

interface SourceFile {
  path: string
  url: string
  bytes: number
  sha256?: string
}

interface FakeSource {
  id: string
  role: string
  tier: string
  revision: string
  repo: string
  commit: string
  files: SourceFile[]
  license: { id: string; url: string }
}

const roots: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'models-package-'))

  roots.push(dir)

  return dir
}

function sha256Of(body: Buffer): string {
  return createHash('sha256').update(body).digest('hex')
}

function bytesOf(body: Buffer): Uint8Array<ArrayBuffer> {
  return new Uint8Array(body)
}

function makeSource(body: Buffer): FakeSource {
  return {
    id: 'demo',
    role: 'upscale',
    tier: 'fast',
    revision: 'abc1234',
    repo: 'test/repo',
    commit: 'abc1234',
    files: [
      {
        path: 'model.onnx',
        url: 'https://example.com/model.onnx',
        bytes: body.byteLength,
        sha256: sha256Of(body),
      },
    ],
    license: { id: 'MIT', url: 'https://example.com/LICENSE' },
  }
}

/**
 * Entry names of a ustar archive, in file order.
 */
function tarNames(tar: Buffer): string[] {
  const names: string[] = []
  let offset = 0

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)

    if (
      header.every((byte) => {
        return byte === 0
      })
    ) {
      break
    }

    const name = header.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')
    const sizeText = header.subarray(124, 136).toString('ascii').replace(/\0.*$/u, '').trim()
    const size = Number.parseInt(sizeText, 8)

    names.push(name)
    offset += 512 + Math.ceil(size / 512) * 512
  }

  return names
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

describe('tar writer', () => {
  it('sorts entries and writes stable ustar headers', () => {
    const tar = buildTar([
      { name: 'model.onnx', body: Buffer.from('model') },
      { name: 'LICENSE', body: Buffer.from('MIT') },
    ])

    expect(tarNames(tar)).toEqual(['LICENSE', 'model.onnx'])
    expect(tar.subarray(0, 100).toString('utf8').replace(/\0.*$/u, '')).toBe('LICENSE')
    expect(tar.subarray(100, 108).toString('ascii')).toBe('0000644\0')
    expect(tar.subarray(108, 116).toString('ascii')).toBe('0000000\0')
    expect(tar.subarray(116, 124).toString('ascii')).toBe('0000000\0')
    expect(tar.subarray(136, 148).toString('ascii')).toBe('00000000000\0')
  })
})

describe('packageModel', () => {
  it('writes the same bytes twice and keeps only the model and license', async () => {
    const root = tempDir()
    const filesDir = path.join(root, 'files')
    const outDir = path.join(root, 'dist')
    const body = Buffer.alloc(2 * 1024 * 1024)

    for (let index = 0; index < body.length; index += 1) {
      body[index] = (index * 37) % 256
    }

    const source = makeSource(body)

    fs.mkdirSync(filesDir, { recursive: true })
    fs.writeFileSync(path.join(filesDir, 'model.onnx'), body)
    fs.writeFileSync(path.join(filesDir, 'LICENSE'), 'MIT\n')
    fs.writeFileSync(path.join(filesDir, 'README.md'), 'excluded\n')
    fs.writeFileSync(path.join(filesDir, '.DS_Store'), 'excluded\n')
    fs.mkdirSync(path.join(filesDir, '__MACOSX'))

    const first = await packageModel({ source, filesDir, outDir })
    const firstBytes = fs.readFileSync(first.archivePath)
    const second = await packageModel({ source, filesDir, outDir })
    const secondBytes = fs.readFileSync(second.archivePath)

    expect(first.manifest.archive).toBe('demo-abc1234.tar.zst')
    expect(second.manifest.sha256).toBe(first.manifest.sha256)
    expect(second.manifest.bytes).toBe(first.manifest.bytes)
    expect(secondBytes.equals(firstBytes)).toBe(true)
    expect(tarNames(zstdDecompressSync(firstBytes))).toEqual(['LICENSE', 'model.onnx'])

    expect(first.manifest.files).toEqual([
      { name: 'model.onnx', bytes: body.byteLength, sha256: sha256Of(body) },
    ])

    expect(first.manifest).toMatchObject({
      id: 'demo',
      role: 'upscale',
      tier: 'fast',
      revision: 'abc1234',
      source: { repo: 'test/repo', commit: 'abc1234' },
      license: 'MIT',
    })
  })
})

describe('manifest', () => {
  it('writes tag and models next to the archives', async () => {
    const root = tempDir()
    const outDir = path.join(root, 'dist')

    const models = [
      {
        id: 'demo',
        role: 'upscale',
        tier: 'fast',
        revision: 'abc1234',
        source: { repo: 'test/repo', commit: 'abc1234' },
        archive: 'demo-abc1234.tar.zst',
        bytes: 10,
        sha256: 'a'.repeat(64),
        license: 'MIT',
        files: [{ name: 'model.onnx', bytes: 4, sha256: 'b'.repeat(64) }],
      },
    ]

    const target = await writeManifest({ outDir, tag: 'models-v1', models })

    expect(JSON.parse(fs.readFileSync(target, 'utf8'))).toEqual({ tag: 'models-v1', models })
  })
})

describe('downloadFile', () => {
  it('resumes a part file with a Range request and checks the sha256', async () => {
    const root = tempDir()
    const target = path.join(root, 'model.onnx')
    const body = Buffer.from('hello world')
    const part = `${target}.part`
    const ranges: string[] = []

    fs.writeFileSync(part, body.subarray(0, 5))

    const result = await downloadFile({
      url: 'https://example.com/model.onnx',
      target,
      bytes: body.byteLength,
      sha256: sha256Of(body),
      fetcher: async (_input: string | URL | Request, init?: RequestInit) => {
        ranges.push(new Headers(init?.headers).get('range') ?? '')

        return new Response(bytesOf(body.subarray(5)), { status: 206 })
      },
    })

    expect(ranges).toEqual(['bytes=5-'])
    expect(fs.readFileSync(target).equals(body)).toBe(true)
    expect(fs.existsSync(part)).toBe(false)
    expect(result.skipped).toBe(false)
  })

  it('refuses a source that is not HTTPS', async () => {
    const root = tempDir()

    await expect(
      downloadFile({ url: 'http://example.com/model.onnx', target: path.join(root, 'model.onnx') }),
    ).rejects.toThrow('not HTTPS')
  })
})

describe('discoverModels', () => {
  it('keeps ONNX repos and suggests the source entry', async () => {
    const lines: string[] = []

    const body = [
      { id: 'a/b', tags: ['license:mit'], siblings: [{ rfilename: 'm.onnx', size: 5 }] },
      { id: 'a/c', siblings: [] },
    ]

    await discoverModels({
      terms: ['realesrgan'],
      sources: [{ id: 'realesr-x4plus', resolved: false }],
      fetcher: async (input: string | URL | Request) => {
        expect(String(input)).toBe(
          'https://huggingface.co/api/models?search=realesrgan&filter=onnx&sort=downloads&direction=-1&limit=20',
        )

        return new Response(JSON.stringify(body), { status: 200 })
      },
      out: (line: string) => {
        lines.push(line)
      },
    })

    expect(lines).toHaveLength(3)

    expect(lines).toContain('[models] a/b downloads=0 license=mit gated=no onnx=m.onnx(5 bytes)')

    expect(lines).toContain('[models] suggest sources.json realesr-x4plus: repo a/b, files m.onnx')
  })
})

describe('parseArgs', () => {
  it('reads the defaults', () => {
    expect(parseArgs({ argv: [], env: {} })).toMatchObject({
      modelsDir: '/Volumes/ram/upai-models',
      repo: 'jefoce/unplatform-ai',
      tag: 'models-v1',
      upload: true,
    })
  })

  it('takes flags over environment values', () => {
    const options = parseArgs({
      argv: [
        '--dir',
        '/tmp/models',
        '--repo',
        'me/repo',
        '--tag',
        'models-v2',
        '--only',
        'u2net',
        '--skip-download',
        '--no-upload',
      ],
      env: { UPAI_MODELS_DIR: '/env/models', UPAI_MODELS_REPO: 'env/repo' },
    })

    expect(options).toMatchObject({
      modelsDir: '/tmp/models',
      repo: 'me/repo',
      tag: 'models-v2',
      only: 'u2net',
      skipDownload: true,
      upload: false,
    })
  })
})
