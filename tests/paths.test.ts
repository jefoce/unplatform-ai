import path from 'node:path'

import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import type { BuiltinModel } from '@/core/models/model-schema'
import { modelDir, modelFilePath, modelMarkerPath, modelPartPath } from '@/server/models/store'
import {
  downloadPaths,
  imageOutputPath,
  imageRecordPath,
  toolRecordPath,
  uploadPaths,
} from '@/server/paths'
import { consumeExportPath, rememberExportPath } from '@/server/services/export-tokens'
import { engineModuleEntry } from '@/server/tools/onnx/engine-process'

const UNICODE_NAME = 'Jöhn Dœ'
const SPACED_NAME = 'Jöhn Dœ with spaces'
const LONG_NAME = 'ü'.repeat(140)

function modelWithId(id: string): BuiltinModel {
  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === 'birefnet-lite'
  })

  if (isNil(model)) {
    throw new Error('birefnet-lite fixture is missing')
  }

  return { ...model, id }
}

describe('storage path builders', () => {
  it('keeps a unicode id intact', () => {
    expect(imageRecordPath(UNICODE_NAME)).toContain(`${UNICODE_NAME}.json`)
    expect(toolRecordPath(UNICODE_NAME)).toContain(`${UNICODE_NAME}.json`)

    expect(imageOutputPath({ id: UNICODE_NAME, index: 0, ext: '.png' })).toContain(
      `${UNICODE_NAME}-0.png`,
    )
  })

  it('keeps spaces and a path over 260 characters', () => {
    const paths = downloadPaths(SPACED_NAME)

    expect(paths.video).toContain(`${SPACED_NAME}.mp4`)
    expect(uploadPaths(LONG_NAME, '.webp').media).toContain(`${LONG_NAME}.webp`)
  })
})

describe('model path builders', () => {
  it('keeps a unicode model id intact', () => {
    const model = modelWithId(UNICODE_NAME)

    expect(modelDir(model)).toContain(UNICODE_NAME)
    expect(modelMarkerPath(model)).toContain(path.join(UNICODE_NAME, '.installed.json'))
    expect(modelPartPath(model)).toContain(`${UNICODE_NAME}.tar.zst.part`)
  })

  it('keeps a long model id intact', () => {
    expect(modelDir(modelWithId(LONG_NAME))).toContain(LONG_NAME)
  })

  it('still rejects a model file name that leaves its folder', () => {
    const model = modelWithId(UNICODE_NAME)

    expect(() => {
      return modelFilePath({ model, name: '../escape.onnx' })
    }).toThrow()
  })
})

describe('engine path builder', () => {
  it('keeps spaces and unicode in the worker path', () => {
    const relative = path.join(SPACED_NAME, 'session-worker.mjs')

    expect(engineModuleEntry(relative)).toContain(relative)
  })

  it('keeps a path over 260 characters', () => {
    const relative = path.join(LONG_NAME, 'session-worker.mjs')

    expect(engineModuleEntry(relative)).toContain(relative)
  })
})

describe('export path grants', () => {
  it('round-trips a unicode path with spaces', () => {
    rememberExportPath(SPACED_NAME)

    expect(consumeExportPath(SPACED_NAME)).toBe(true)
    expect(consumeExportPath(SPACED_NAME)).toBe(false)
  })

  it('round-trips a path over 260 characters', () => {
    rememberExportPath(LONG_NAME)

    expect(consumeExportPath(LONG_NAME)).toBe(true)
  })
})
