import 'server-only'

import { pathToFileURL } from 'node:url'

import { isNil } from 'lodash-es'

import { type EnginePack, enginePlatformKey, findEnginePack } from '@/core/engines/engine-pack'
import { CUDA_REASONS, type EngineDeviceProbe } from '@/core/engines/engine-types'
import type { EngineDeviceSetting } from '@/core/settings/engine-device'
import { getCudaProbe } from '@/server/engines/cuda-probe'
import { ensureCudaRuntime } from '@/server/engines/cuda-runtime'
import type { CudaRuntimeHandle } from '@/server/engines/cuda-runtime-plan'
import { HttpError } from '@/server/errors'
import { readEngineDevice } from '@/server/settings/store'

const CUDA_PACK_ID = 'onnxruntime-cuda'

/**
 * ONNX Runtime logs a telemetry warning on every new session.
 * Disable it in the child env so one bootstrap warning stays one per boot.
 */
const ENGINE_TELEMETRY_ENV = { ORT_DISABLE_TELEMETRY: '1' } as const

export interface EngineSpawnEnvParams {
  base?: NodeJS.ProcessEnv
  setting?: EngineDeviceSetting
  platform?: string
  arch?: string
  probe?: () => Promise<EngineDeviceProbe>
  ensureRuntime?: (pack: EnginePack) => Promise<CudaRuntimeHandle>
}

function applyDeviceSetting(
  base: NodeJS.ProcessEnv,
  setting: EngineDeviceSetting,
): NodeJS.ProcessEnv {
  if (setting.device === 'auto') {
    return { ...base, ...ENGINE_TELEMETRY_ENV }
  }

  return {
    ...base,
    UNPLATFORM_ENGINE_DEVICE: JSON.stringify(setting),
    ...ENGINE_TELEMETRY_ENV,
  }
}

function isGpuSetting(setting: EngineDeviceSetting): boolean {
  return setting.device === 'auto' || setting.device === 'cuda'
}

/**
 * Environment for a new engine child.
 * The saved device setting is read here, and ONNX telemetry stays off.
 */
export function engineDeviceEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return applyDeviceSetting(base, readEngineDevice())
}

interface ResolveGpuEnvParams {
  base: NodeJS.ProcessEnv
  setting: EngineDeviceSetting
  probe: () => Promise<EngineDeviceProbe>
  ensureRuntime: (pack: EnginePack) => Promise<CudaRuntimeHandle>
}

async function resolveGpuEnv(params: ResolveGpuEnvParams): Promise<NodeJS.ProcessEnv> {
  const probe = await params.probe()

  if (!probe.ready) {
    if (params.setting.device === 'cuda') {
      const reason = probe.reason ?? probe.optionReason ?? CUDA_REASONS.unavailable

      throw new HttpError(500, reason)
    }

    return applyDeviceSetting(params.base, params.setting)
  }

  const pack = findEnginePack(CUDA_PACK_ID)

  if (isNil(pack)) {
    throw new HttpError(500, CUDA_REASONS.noPack)
  }

  const runtime = await params.ensureRuntime(pack)

  return {
    ...params.base,
    ...ENGINE_TELEMETRY_ENV,
    UNPLATFORM_ENGINE_DEVICE: JSON.stringify({ ...params.setting, device: 'cuda' }),
    UNPLATFORM_ORT_MODULE: pathToFileURL(runtime.indexJs).href,
  }
}

function ensureRuntimeFor(pack: EnginePack): Promise<CudaRuntimeHandle> {
  return ensureCudaRuntime({ pack })
}

/**
 * Child environment for one spawn.
 * On Linux x64 a ready CUDA probe switches Auto to CUDA and loads the overlay runtime.
 */
export async function engineSpawnEnv(
  params: EngineSpawnEnvParams = {},
): Promise<NodeJS.ProcessEnv> {
  const setting = params.setting ?? readEngineDevice()
  const base = params.base ?? process.env
  const platform = params.platform ?? process.platform
  const arch = params.arch ?? process.arch
  const isLinux = enginePlatformKey(platform, arch) === 'linux-x64'

  if (!isLinux || !isGpuSetting(setting)) {
    return applyDeviceSetting(base, setting)
  }

  return resolveGpuEnv({
    base,
    setting,
    probe: params.probe ?? getCudaProbe,
    ensureRuntime: params.ensureRuntime ?? ensureRuntimeFor,
  })
}
