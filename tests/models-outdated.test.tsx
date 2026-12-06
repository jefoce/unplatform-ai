// @vitest-environment jsdom
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { cleanup, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'

import type { BuiltinModel } from '@/core/models/model-schema'
import { ModelStateLabel } from '@/features/models/model-state-label'
import type * as StatusModule from '@/server/models/status'
import type * as StoreModule from '@/server/models/store'

const ROOT = path.join(os.tmpdir(), `models-outdated-${process.pid}-${Date.now()}`)

let status: typeof StatusModule
let store: typeof StoreModule

function makeModel(id: string): BuiltinModel {
  return {
    id,
    name: 'Outdated test model',
    role: 'restore',
    tier: 'faces',
    archiveUrl:
      'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/fixture.tar.zst',
    archiveBytes: 8,
    extractedBytes: 8,
    archiveSha256: '2'.repeat(64),
    license: 'MIT',
    minFreeMemoryMb: 1,
  }
}

beforeAll(async () => {
  process.env.STORAGE_ROOT = ROOT
  status = await import('@/server/models/status')
  store = await import('@/server/models/store')
})

afterEach(cleanup)

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('outdated model pack', () => {
  it('reports a stale marker as outdated instead of absent', async () => {
    const model = makeModel('test-outdated-state')
    const dir = store.modelDir(model)

    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'model.onnx'), 'weights')

    await store.writeInstalledMarker({
      model: { ...model, archiveSha256: '1'.repeat(64) },
      dir,
    })

    expect(await store.isModelInstalled(model)).toBe(false)
    expect(await store.isModelOutdated(model)).toBe(true)

    const view = await status.getModelView(model)

    expect(view.state).toBe('outdated')
  })

  it('labels an outdated pack as Update available', () => {
    render(<ModelStateLabel state="outdated" />)

    expect(screen.getByText('Update available')).toBeDefined()
  })
})
