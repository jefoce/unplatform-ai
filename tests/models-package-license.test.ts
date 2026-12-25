import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  licenseTextFor,
  updateAppFiles,
  validateSources,
} from '../scripts/models/package-models.mjs'

interface LicenseSource {
  id: string
  role: string
  tier: string
  revision: string
  repo: string
  commit: string
  files: {
    path: string
    url: string
    bytes: number
    sha256: string
  }[]
  license: { id: string; url: string }
}

const roots: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'models-package-license-'))

  roots.push(dir)

  return dir
}

afterEach(() => {
  for (const root of roots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

function makeSource(): LicenseSource {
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
        bytes: 4,
        sha256: 'a'.repeat(64),
      },
    ],
    license: { id: 'MIT', url: 'https://spdx.org/licenses/MIT.html' },
  }
}

describe('validateSources', () => {
  it('rejects a license id that is not exact SPDX case', () => {
    const source = makeSource()

    source.license = { id: 'mit', url: 'https://spdx.org/licenses/mit.html' }

    expect(() => {
      validateSources([source])
    }).toThrow(/exact SPDX id/u)
  })

  it('accepts an exact SPDX id', () => {
    expect(() => {
      validateSources([makeSource()])
    }).not.toThrow()
  })
})

describe('a license outside the SPDX list', () => {
  const license = {
    id: 'LicenseRef-OpenRAIL-M',
    url: 'https://example.com/LICENSE',
    file: 'supertonic-3-LICENSE.txt',
  }

  it('packs its own text word for word', async () => {
    const source = { ...makeSource(), license }
    const file = path.join(process.cwd(), 'scripts/models/licenses', license.file)

    expect(() => {
      validateSources([source])
    }).not.toThrow()

    expect(await licenseTextFor(source)).toBe(fs.readFileSync(file, 'utf8'))
    expect(await licenseTextFor(source)).toContain('Use Restrictions')
  })
})

describe('licenseTextFor', () => {
  it('writes the SPDX text for a pack', async () => {
    const text = await licenseTextFor(makeSource())

    expect(text).toContain('MIT License')
    expect(text.endsWith('\n')).toBe(true)
  })
})

function builtinBlock(id: string): string {
  return [
    'export const BUILTIN_MODELS = [',
    '  {',
    `    id: '${id}',`,
    '    archiveUrl:',
    `      'https://example.com/${id}.tar.zst',`,
    '    archiveBytes: 1,',
    '    extractedBytes: 2,',
    `    archiveSha256: '${'b'.repeat(64)}',`,
    "    license: 'apache-2.0',",
    '  },',
    '] satisfies readonly BuiltinModel[]',
    '',
  ].join('\n')
}

describe('updateAppFiles builtin list', () => {
  it('resolves the builtin file by id across the split lists', async () => {
    const root = tempDir()
    const mainFile = path.join(root, 'builtin-models.ts')
    const extraFile = path.join(root, 'builtin-models-extra.ts')
    const sourcesFile = path.join(root, 'sources.json')
    const sha256 = 'c'.repeat(64)

    fs.writeFileSync(mainFile, builtinBlock('demo'))
    fs.writeFileSync(extraFile, builtinBlock('sam2-tiny'))

    fs.writeFileSync(
      sourcesFile,
      `${JSON.stringify(
        {
          models: [
            {
              id: 'sam2-tiny',
              license: { id: 'mit', url: 'https://spdx.org/licenses/mit.html' },
            },
          ],
        },
        null,
        2,
      )}\n`,
    )

    await updateAppFiles({
      source: { id: 'sam2-tiny' },
      manifest: { bytes: 205654, extractedBytes: 242869, sha256, license: 'MIT' },
      builtinFiles: [mainFile, extraFile],
      sourcesFile,
    })

    expect(fs.readFileSync(mainFile, 'utf8')).toBe(builtinBlock('demo'))
    expect(fs.readFileSync(extraFile, 'utf8')).toContain('archiveBytes: 205_654,')
  })
})

describe('updateAppFiles', () => {
  it('rewrites the builtin archive fields and the source license url', async () => {
    const root = tempDir()
    const builtinFile = path.join(root, 'builtin-models.ts')
    const sourcesFile = path.join(root, 'sources.json')
    const sha256 = 'c'.repeat(64)

    fs.writeFileSync(
      builtinFile,
      [
        'export const BUILTIN_MODELS = [',
        '  {',
        "    id: 'demo',",
        '    archiveUrl:',
        "      'https://example.com/demo.tar.zst',",
        '    archiveBytes: 1,',
        '    extractedBytes: 2,',
        `    archiveSha256: '${'b'.repeat(64)}',`,
        "    license: 'apache-2.0',",
        '  },',
        '] satisfies readonly BuiltinModel[]',
        '',
      ].join('\n'),
    )

    fs.writeFileSync(
      sourcesFile,
      `${JSON.stringify(
        {
          models: [
            {
              id: 'demo',
              license: {
                id: 'mit',
                url: 'https://spdx.org/licenses/mit.html',
                notices: [{ url: 'https://example.com/LICENSE', file: 'demo.txt' }],
              },
            },
          ],
        },
        null,
        2,
      )}\n`,
    )

    await updateAppFiles({
      source: { id: 'demo' },
      manifest: { bytes: 205654, extractedBytes: 242869, sha256, license: 'MIT' },
      builtinFile,
      sourcesFile,
    })

    const builtin = fs.readFileSync(builtinFile, 'utf8')
    const sources = JSON.parse(fs.readFileSync(sourcesFile, 'utf8'))

    expect(builtin).toContain('archiveBytes: 205_654,')
    expect(builtin).toContain('extractedBytes: 242_869,')
    expect(builtin).toContain(`archiveSha256: '${sha256}',`)
    expect(builtin).toContain("license: 'MIT',")

    expect(sources.models[0].license).toEqual({
      id: 'MIT',
      url: 'https://spdx.org/licenses/MIT.html',
      notices: [{ url: 'https://example.com/LICENSE', file: 'demo.txt' }],
    })
  })
})
