import fs from 'node:fs/promises'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import type { BuiltinModel, DepthInput } from '@/core/models/model-schema'
import { modelDir } from '@/server/models/store'
import { readPreprocessor } from '@/server/tools/blur-background/depth'

const ROW_DEPTH_INPUT: DepthInput = {
  size: 392,
  divisor: 28,
  mean: [0.5, 0.5, 0.5],
  std: [0.25, 0.25, 0.25],
  resample: 1,
}

const CONFIG_MODEL_ID = 'depth-config-wins'

function depthModel(id: string, depthInput?: DepthInput): BuiltinModel {
  return {
    id,
    name: 'Depth test model',
    role: 'depth',
    archiveUrl: 'https://github.com/jefoce/unplatform-ai/releases/download/models-v1/depth.tar.zst',
    archiveBytes: 1,
    extractedBytes: 1,
    archiveSha256: '0'.repeat(64),
    license: 'apache-2.0',
    minFreeMemoryMb: 2048,
    depthMode: 'metric',
    depthInput,
  }
}

afterAll(async () => {
  await fs.rm(modelDir(depthModel(CONFIG_MODEL_ID)), { recursive: true, force: true })
})

describe('depth preprocessor defaults', () => {
  it('uses the model row when the pack has no config file', async () => {
    const model = depthModel('depth-row-defaults', ROW_DEPTH_INPUT)

    await expect(readPreprocessor(model)).resolves.toEqual({
      size: ROW_DEPTH_INPUT.size,
      multipleOf: ROW_DEPTH_INPUT.divisor,
      resample: ROW_DEPTH_INPUT.resample,
      mean: ROW_DEPTH_INPUT.mean,
      std: ROW_DEPTH_INPUT.std,
    })
  })

  it('uses the unverified fallback when the row has no depth input', async () => {
    const model = depthModel('depth-fallback')

    await expect(readPreprocessor(model)).resolves.toEqual({
      size: 518,
      multipleOf: 14,
      resample: 3,
      mean: [0.485, 0.456, 0.406],
      std: [0.229, 0.224, 0.225],
    })
  })

  it('lets a config file override the row defaults', async () => {
    const model = depthModel(CONFIG_MODEL_ID, ROW_DEPTH_INPUT)
    const dir = modelDir(model)

    await fs.mkdir(dir, { recursive: true })

    await fs.writeFile(
      path.join(dir, 'preprocessor_config.json'),
      JSON.stringify({
        size: { longest_edge: 504 },
        ensure_multiple_of: 16,
        resample: 2,
        image_mean: [0.4, 0.4, 0.4],
        image_std: [0.2, 0.2, 0.2],
      }),
    )

    await expect(readPreprocessor(model)).resolves.toEqual({
      size: 504,
      multipleOf: 16,
      resample: 2,
      mean: [0.4, 0.4, 0.4],
      std: [0.2, 0.2, 0.2],
    })
  })
})
