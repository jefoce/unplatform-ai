import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  CUDA_PROVIDER_FILES,
  ENGINE_PACKS,
  EnginePackIdSchema,
  EnginePackSchema,
  enginePacksForPlatform,
  enginePlatformKey,
  findEnginePack,
  isEnginePlatformSupported,
  ONNXRUNTIME_VERSION,
} from '@/core/engines/engine-pack'
import {
  CUDA_REASONS,
  ENGINE_DEVICE_OPTION_LABEL,
  engineDeviceOption,
  type EngineDeviceProbe,
} from '@/core/engines/engine-types'

const EXPECTED_URL =
  'https://github.com/microsoft/onnxruntime/releases/download/v1.31.1/onnxruntime-linux-x64-gpu_cuda12-1.31.1.tgz'

const EXPECTED_BYTES = 450_233_079
const EXPECTED_SHA = '57cd51f677eca19a269cdba31b0c16c15d73a8feea41f170aa8b750447ab1f70'

function shippedOrtVersion(): string {
  const file = path.join(process.cwd(), 'node_modules', 'onnxruntime-node', 'package.json')
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { version: string }

  return parsed.version
}

function basePack() {
  return {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    platforms: ['linux-x64'],
    version: ONNXRUNTIME_VERSION,
    provider: 'cuda',
    license: 'MIT',
    archiveUrl: EXPECTED_URL,
    archiveBytes: EXPECTED_BYTES,
    archiveSha256: EXPECTED_SHA,
    files: [...CUDA_PROVIDER_FILES],
  }
}

function probe(overrides: Partial<EngineDeviceProbe> = {}): EngineDeviceProbe {
  return {
    supported: true,
    available: true,
    ready: false,
    step: 'driver',
    reason: CUDA_REASONS.noGpu,
    optionReason: CUDA_REASONS.unavailable,
    label: ENGINE_DEVICE_OPTION_LABEL,
    needsPack: false,
    benchmarkMs: null,
    checkedAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  }
}

describe('engine pack manifest', () => {
  it('matches the shipped ONNX Runtime version', () => {
    expect(ONNXRUNTIME_VERSION).toBe('1.31.1')
    expect(ONNXRUNTIME_VERSION).toBe(shippedOrtVersion())
  })

  it('registers the Linux NVIDIA CUDA archive with pinned facts', () => {
    const cuda = findEnginePack('onnxruntime-cuda')

    expect(cuda).not.toBeNull()
    expect(cuda?.name).toBe('NVIDIA CUDA runtime')
    expect(cuda?.platforms).toEqual(['linux-x64'])
    expect(cuda?.version).toBe(ONNXRUNTIME_VERSION)
    expect(cuda?.provider).toBe('cuda')
    expect(cuda?.license).toBe('MIT')
    expect(cuda?.archiveUrl).toBe(EXPECTED_URL)
    expect(cuda?.archiveBytes).toBe(EXPECTED_BYTES)
    expect(cuda?.archiveSha256).toBe(EXPECTED_SHA)

    expect(cuda?.files).toEqual([
      'libonnxruntime_providers_cuda.so',
      'libonnxruntime_providers_shared.so',
    ])
  })

  it('validates every registered pack', () => {
    for (const pack of ENGINE_PACKS) {
      expect(EnginePackSchema.parse(pack)).toEqual(pack)
    }
  })

  it('rejects malformed packs', () => {
    const invalid = [
      basePack(),
      { ...basePack(), id: 'Bad Id' },
      { ...basePack(), version: '1.30.0' },
      {
        ...basePack(),
        archiveUrl: 'http://github.com/microsoft/onnxruntime/releases/download/v1/archive.tgz',
      },
      { ...basePack(), archiveUrl: 'https://example.com/archive.tgz' },
      { ...basePack(), archiveUrl: 'https://github.com/microsoft/onnxruntime/archive.tgz' },
      {
        ...basePack(),
        archiveUrl: 'https://github.com/microsoft/onnxruntime/releases/download/v1/archive.tar.zst',
      },
      { ...basePack(), archiveBytes: 0 },
      { ...basePack(), archiveBytes: 1.5 },
      { ...basePack(), archiveSha256: 'abc' },
      { ...basePack(), files: [] },
      { ...basePack(), files: ['../libonnxruntime_providers_cuda.so'] },
      { ...basePack(), files: ['a.so', 'a.so'] },
      { ...basePack(), platforms: ['darwin-arm64'] },
      { ...basePack(), provider: 'tensorrt' },
      { ...basePack(), license: 'GPL-3.0' },
    ]

    expect(EnginePackSchema.safeParse(basePack()).success).toBe(true)

    for (const candidate of invalid.slice(1)) {
      expect(EnginePackSchema.safeParse(candidate).success).toBe(false)
    }
  })

  it('validates pack ids', () => {
    expect(EnginePackIdSchema.safeParse('onnxruntime-cuda').success).toBe(true)
    expect(EnginePackIdSchema.safeParse('ONNX Runtime').success).toBe(false)
  })

  it('lists packs by platform key', () => {
    expect(enginePlatformKey('linux', 'x64')).toBe('linux-x64')
    expect(isEnginePlatformSupported('linux-x64')).toBe(true)
    expect(isEnginePlatformSupported('darwin-arm64')).toBe(false)

    expect(
      enginePacksForPlatform('linux-x64').map((pack) => {
        return pack.id
      }),
    ).toContain('onnxruntime-cuda')

    expect(enginePacksForPlatform('darwin-arm64')).toEqual([])
    expect(findEnginePack('missing-pack')).toBeNull()
  })
})

describe('engine device option', () => {
  it('keeps GPU off with the plain unavailable reason when there is no NVIDIA GPU', () => {
    const option = engineDeviceOption(probe())

    expect(option).toEqual({
      label: 'GPU (CUDA)',
      isDisabled: true,
      reason: 'Not available on this computer',
      needsPack: false,
    })
  })

  it('surfaces each later probe stage reason', () => {
    expect(
      engineDeviceOption(
        probe({ step: 'cuda', reason: CUDA_REASONS.noCuda, optionReason: CUDA_REASONS.noCuda }),
      ),
    ).toMatchObject({ isDisabled: true, reason: 'CUDA 12 not found', needsPack: false })

    expect(
      engineDeviceOption(
        probe({
          step: 'cudnn',
          reason: CUDA_REASONS.noCudnn,
          optionReason: CUDA_REASONS.noCudnn,
        }),
      ),
    ).toMatchObject({ isDisabled: true, reason: 'cuDNN 9 not found' })

    expect(
      engineDeviceOption(
        probe({
          step: 'pack',
          reason: CUDA_REASONS.noPack,
          optionReason: CUDA_REASONS.noPack,
          needsPack: true,
        }),
      ),
    ).toMatchObject({
      isDisabled: true,
      reason: 'GPU pack not installed (Download)',
      needsPack: true,
    })

    expect(
      engineDeviceOption(
        probe({
          step: 'benchmark',
          reason: CUDA_REASONS.benchmarkFailed,
          optionReason: CUDA_REASONS.benchmarkFailed,
        }),
      ),
    ).toMatchObject({ isDisabled: true, reason: 'GPU benchmark failed' })
  })

  it('enables the GPU option when the benchmark passed', () => {
    expect(
      engineDeviceOption(
        probe({
          ready: true,
          step: 'ready',
          reason: null,
          optionReason: null,
          benchmarkMs: 12,
        }),
      ),
    ).toEqual({ label: 'GPU (CUDA)', isDisabled: false, reason: null, needsPack: false })
  })

  it('disables the GPU option on other platforms', () => {
    expect(
      engineDeviceOption(
        probe({
          supported: false,
          available: false,
          step: 'platform',
          reason: CUDA_REASONS.unavailable,
          optionReason: CUDA_REASONS.unavailable,
          checkedAt: null,
        }),
      ),
    ).toMatchObject({ isDisabled: true, reason: 'Not available on this computer' })
  })
})
