import { isEmpty, isNil } from 'lodash-es'

import {
  ENGINE_DEVICE_OPTION_LABEL,
  type EngineDeviceOption,
  engineDeviceOption,
  type EngineDeviceProbe,
  type EnginePacksResponse,
} from '@/core/engines/engine-types'
import { DEFAULT_ENGINE_DEVICE, type EngineDeviceSetting } from '@/core/settings/engine-device'

export interface EngineDeviceChoice {
  id: string
  label: string
  setting: EngineDeviceSetting
}

export interface EngineDeviceControls {
  choices: EngineDeviceChoice[]
  optionDisabled: (id: string) => boolean
  optionReason: (id: string) => string | null
  optionDetail: (id: string) => string | null
  reasonProbe: EngineDeviceProbe | null
}

const GPU_OPTION_ID = 'cuda'

const AUTO_CHOICE: EngineDeviceChoice = {
  id: 'auto',
  label: 'Auto',
  setting: DEFAULT_ENGINE_DEVICE,
}

const CPU_CHOICE: EngineDeviceChoice = { id: 'cpu', label: 'CPU', setting: { device: 'cpu' } }

/**
 * Device choices for the platform.
 * A GPU row appears only where the runtime has a provider for it.
 */
function deviceOptions(
  platform: string | undefined,
  engineData: EnginePacksResponse | undefined,
): EngineDeviceChoice[] {
  if (platform === 'darwin') {
    return [
      AUTO_CHOICE,
      CPU_CHOICE,
      { id: 'coreml', label: 'CoreML', setting: { device: 'coreml' } },
    ]
  }

  if (platform === 'win32') {
    return [
      AUTO_CHOICE,
      CPU_CHOICE,
      { id: 'dml:0', label: 'DirectML GPU 0', setting: { device: 'dml', deviceId: 0 } },
    ]
  }

  const choices: EngineDeviceChoice[] = [AUTO_CHOICE, CPU_CHOICE]

  if (engineData?.supported === true) {
    let label = ENGINE_DEVICE_OPTION_LABEL

    if (!isEmpty(engineData.probe.label)) {
      label = engineData.probe.label
    }

    choices.push({ id: GPU_OPTION_ID, label, setting: { device: 'cuda' } })
  }

  return choices
}

function probeOption(engineData: EnginePacksResponse | undefined): EngineDeviceOption | null {
  if (engineData?.supported !== true) {
    return null
  }

  return engineDeviceOption(engineData.probe)
}

function reasonProbeOf(engineData: EnginePacksResponse | undefined): EngineDeviceProbe | null {
  if (isNil(engineData) || !engineData.supported) {
    return null
  }

  if (engineData.probe.ready || engineData.probe.step === 'driver') {
    return null
  }

  if (isNil(engineData.probe.reason)) {
    return null
  }

  return engineData.probe
}

function detailOf(engineData: EnginePacksResponse | undefined, id: string): string | null {
  if (id !== GPU_OPTION_ID || isNil(engineData)) {
    return null
  }

  if (!engineData.probe.ready || isNil(engineData.probe.benchmarkMs)) {
    return null
  }

  return `${Math.round(engineData.probe.benchmarkMs)} ms`
}

export function engineDeviceControls(
  platform: string | undefined,
  engineData: EnginePacksResponse | undefined,
): EngineDeviceControls {
  const gpuOption = probeOption(engineData)

  const optionDisabled = (id: string): boolean => {
    if (id !== GPU_OPTION_ID) {
      return false
    }

    if (isNil(gpuOption)) {
      return true
    }

    return gpuOption.isDisabled
  }

  const optionReason = (id: string): string | null => {
    if (id !== GPU_OPTION_ID) {
      return null
    }

    return gpuOption?.reason ?? null
  }

  const optionDetail = (id: string): string | null => {
    return detailOf(engineData, id)
  }

  return {
    choices: deviceOptions(platform, engineData),
    optionDisabled,
    optionReason,
    optionDetail,
    reasonProbe: reasonProbeOf(engineData),
  }
}

export function findCurrentChoice(
  choices: readonly EngineDeviceChoice[],
  setting: EngineDeviceSetting,
): EngineDeviceChoice {
  const match = choices.find((choice) => {
    return choice.setting.device === setting.device && choice.setting.deviceId === setting.deviceId
  })

  if (!isNil(match)) {
    return match
  }

  return choices[0] ?? AUTO_CHOICE
}
