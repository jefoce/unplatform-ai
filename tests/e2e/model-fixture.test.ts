import { mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import appManifest from '../fixtures/app-manifest.json'
import { installBuiltinModel } from './lib/server.mjs'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => {
      return rm(root, { recursive: true, force: true })
    }),
  )
})

describe('installBuiltinModel', () => {
  it('writes the marker that matches the app manifest entry', async () => {
    const storageRoot = await mkdtemp(path.join(os.tmpdir(), 'upai-model-fixture-'))

    roots.push(storageRoot)

    await installBuiltinModel({ storageRoot }, 'nafnet-sidd')

    const raw = await readFile(
      path.join(storageRoot, 'models', 'nafnet-sidd', '.installed.json'),
      'utf8',
    )

    const marker = JSON.parse(raw)

    const model = appManifest.models.find((entry) => {
      return entry.id === 'nafnet-sidd'
    })

    expect(model).toBeDefined()
    expect(marker.archiveSha256).toBe(model?.archiveSha256)
    expect(marker.bytes).toBe(model?.archiveBytes)
    expect(marker.license).toBe(model?.license)
  })
})
