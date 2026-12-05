import { describe, expect, it } from 'vitest'

import { ToolCreateSchema } from '@/core/api/tools'
import { readEngineDevice, writeEngineDevice } from '@/server/settings/store'
import { engineDeviceEnv } from '@/server/tools/onnx/engine-process'

const BODY = {
  role: 'upscale',
  engine: 'builtin',
  source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
  fromVersionId: null,
  inputs: { scale: 2 },
} as const

describe('engine device setting', () => {
  it('reaches the next spawn after a change, with no request field', () => {
    writeEngineDevice({ device: 'coreml' })

    expect(readEngineDevice()).toEqual({ device: 'coreml' })

    expect(engineDeviceEnv({ ...process.env }).UNPLATFORM_ENGINE_DEVICE).toBe(
      JSON.stringify({ device: 'coreml' }),
    )

    writeEngineDevice({ device: 'auto' })

    expect(engineDeviceEnv({ ...process.env }).UNPLATFORM_ENGINE_DEVICE).toBeUndefined()
  })

  it('rejects an engine device on the tool create body', () => {
    expect(ToolCreateSchema.safeParse(BODY).success).toBe(true)

    expect(
      ToolCreateSchema.safeParse({ ...BODY, engineDevice: { device: 'coreml' } }).success,
    ).toBe(false)
  })
})
