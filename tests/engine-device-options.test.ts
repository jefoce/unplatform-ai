import { describe, expect, it } from 'vitest'

import type { EnginePacksResponse } from '@/core/engines/engine-types'
import { engineDeviceControls } from '@/features/settings/engine-device-options'

import { makeResponse } from './helpers/engines-fixture'

function choiceIds(platform: string, engineData: EnginePacksResponse): string[] {
  return engineDeviceControls(platform, engineData).choices.map((choice) => {
    return choice.id
  })
}

describe('engineDeviceControls platform choices', () => {
  it('offers CoreML on darwin', () => {
    expect(choiceIds('darwin', makeResponse())).toEqual(['auto', 'cpu', 'coreml'])
  })

  it('offers DirectML on win32', () => {
    expect(choiceIds('win32', makeResponse())).toEqual(['auto', 'cpu', 'dml:0'])
  })

  it('offers CUDA on linux when the runtime is supported', () => {
    const controls = engineDeviceControls('linux', makeResponse())

    expect(choiceIds('linux', makeResponse())).toEqual(['auto', 'cpu', 'cuda'])
    expect(controls.optionDisabled('cuda')).toBe(false)
  })

  it('hides CUDA on linux when the runtime is unsupported', () => {
    const response = makeResponse({ supported: false, platform: 'linux-arm64' })
    const controls = engineDeviceControls('linux', response)

    expect(choiceIds('linux', response)).toEqual(['auto', 'cpu'])
    expect(controls.optionDisabled('cuda')).toBe(true)
  })
})
