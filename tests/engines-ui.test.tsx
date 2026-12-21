// @vitest-environment jsdom
import { createRef } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type {
  EngineDeviceProbe,
  EnginePackView,
  EnginePacksResponse,
} from '@/core/engines/engine-types'
import { CUDA_REASONS } from '@/core/engines/engine-types'
import { EngineSection } from '@/features/settings/EngineSection'
import type { SettingsDraft } from '@/features/settings/use-settings-draft'
import type * as EnginesApi from '@/lib/api/engines'
import type * as SystemApi from '@/lib/api/system'

const mocks = vi.hoisted(() => {
  return {
    fetchEnginePacks: vi.fn(),
    downloadEnginePack: vi.fn(),
    cancelEnginePack: vi.fn(),
    deleteEnginePack: vi.fn(),
    fetchSystemCapabilities: vi.fn(),
    confirmAction: vi.fn(),
  }
})

vi.mock('@/lib/api/engines', async (importOriginal) => {
  const actual = await importOriginal<typeof EnginesApi>()

  return {
    ...actual,
    fetchEnginePacks: mocks.fetchEnginePacks,
    downloadEnginePack: mocks.downloadEnginePack,
    cancelEnginePack: mocks.cancelEnginePack,
    deleteEnginePack: mocks.deleteEnginePack,
  }
})

vi.mock('@/lib/api/system', async (importOriginal) => {
  const actual = await importOriginal<typeof SystemApi>()

  return { ...actual, fetchSystemCapabilities: mocks.fetchSystemCapabilities }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

function readyProbe(overrides: Partial<EngineDeviceProbe> = {}): EngineDeviceProbe {
  return {
    supported: true,
    available: true,
    ready: true,
    step: 'ready',
    reason: null,
    optionReason: null,
    label: 'GPU (CUDA)',
    needsPack: false,
    benchmarkMs: 12,
    checkedAt: '2026-01-02T03:04:05.000Z',
    ...overrides,
  }
}

function driverMissingProbe(): EngineDeviceProbe {
  return readyProbe({
    available: false,
    ready: false,
    step: 'driver',
    reason: CUDA_REASONS.noGpu,
    optionReason: CUDA_REASONS.unavailable,
    benchmarkMs: null,
  })
}

function packMissingProbe(): EngineDeviceProbe {
  return readyProbe({
    ready: false,
    step: 'pack',
    reason: CUDA_REASONS.noPack,
    optionReason: CUDA_REASONS.noPack,
    needsPack: true,
    benchmarkMs: null,
  })
}

function makePack(overrides: Partial<EnginePackView> = {}): EnginePackView {
  return {
    id: 'onnxruntime-cuda',
    name: 'NVIDIA CUDA runtime',
    version: '1.31.1',
    provider: 'cuda',
    platforms: ['linux-x64'],
    license: { id: 'MIT', url: 'https://spdx.org/licenses/MIT.html' },
    state: 'absent',
    bytesOnDisk: 0,
    totalBytes: 450_233_079,
    error: null,
    errorKind: null,
    description: null,
    docsUrl: null,
    ...overrides,
  }
}

function makeResponse(params: Partial<EnginePacksResponse> = {}): EnginePacksResponse {
  return {
    platform: 'linux-x64',
    supported: true,
    probe: readyProbe(),
    packs: [makePack()],
    ...params,
  }
}

function renderSection(params: {
  platform?: string
  response?: EnginePacksResponse
  device?: string
}) {
  mocks.fetchSystemCapabilities.mockResolvedValue({
    chooseFiles: false,
    chooseFolder: false,
    platform: params.platform ?? 'linux',
    mockTools: false,
  })

  if (params.response !== undefined) {
    mocks.fetchEnginePacks.mockResolvedValue(params.response)
  }

  const onChange = vi.fn()
  const draft = {
    engine: { value: { device: params.device ?? 'auto' }, onChange },
  } as unknown as SettingsDraft

  render(
    <SWRConfig
      value={{
        provider: () => {
          return new Map()
        },
        dedupingInterval: 0,
      }}
    >
      <EngineSection sectionRef={createRef<HTMLElement>()} draft={draft} />
    </SWRConfig>,
  )

  return { onChange }
}

beforeEach(() => {
  window.localStorage.clear()
  mocks.fetchEnginePacks.mockReset()
  mocks.fetchSystemCapabilities.mockReset()
  mocks.downloadEnginePack.mockReset()
  mocks.cancelEnginePack.mockReset()
  mocks.deleteEnginePack.mockReset()
  mocks.confirmAction.mockReset()
  mocks.fetchEnginePacks.mockResolvedValue(makeResponse())
  mocks.fetchSystemCapabilities.mockResolvedValue({
    chooseFiles: false,
    chooseFolder: false,
    platform: 'linux',
    mockTools: false,
  })
  mocks.downloadEnginePack.mockResolvedValue(makePack())
  mocks.cancelEnginePack.mockResolvedValue(undefined)
  mocks.deleteEnginePack.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

describe('engine section device options', () => {
  it('enables the GPU option on Linux x64 when the probe is ready', async () => {
    const { onChange } = renderSection({})

    await screen.findByText('NVIDIA CUDA runtime')
    fireEvent.click(screen.getByRole('button', { name: 'Device: Auto' }))

    const gpu = await screen.findByRole('radio', { name: /GPU \(CUDA\)/ })

    expect(gpu.getAttribute('aria-disabled')).not.toBe('true')
    expect(within(gpu).getByText('12 ms')).toBeTruthy()

    fireEvent.click(gpu)

    expect(onChange).toHaveBeenCalledWith({ device: 'cuda' })
  })

  it('disables the GPU option with the plain reason when no NVIDIA GPU exists', async () => {
    renderSection({
      response: makeResponse({ probe: driverMissingProbe() }),
    })

    await screen.findByText('NVIDIA CUDA runtime')
    fireEvent.click(screen.getByRole('button', { name: 'Device: Auto' }))

    const gpu = await screen.findByRole('radio', { name: /GPU \(CUDA\)/ })

    expect(gpu.getAttribute('aria-disabled')).toBe('true')
    expect(gpu.getAttribute('title')).toBe('Not available on this computer')
    expect(screen.queryByText('No NVIDIA GPU')).toBeNull()
  })

  it('shows the exact stage reason and a download action when the pack is missing', async () => {
    renderSection({
      response: makeResponse({ probe: packMissingProbe() }),
    })

    const reason = await screen.findByText('GPU pack not installed (Download)')
    const container = reason.closest('[data-engine-reason]')

    expect(container).not.toBeNull()

    const action = within(container as HTMLElement).getByRole('button', { name: 'Download' })

    fireEvent.click(action)

    await waitFor(() => {
      expect(mocks.downloadEnginePack).toHaveBeenCalledWith('onnxruntime-cuda')
    })

    fireEvent.click(screen.getByRole('button', { name: 'Device: Auto' }))

    const gpu = await screen.findByRole('radio', { name: /GPU \(CUDA\)/ })

    expect(gpu.getAttribute('aria-disabled')).toBe('true')
    expect(gpu.getAttribute('title')).toBe('GPU pack not installed (Download)')
  })

  it('keeps darwin options and hides the GPU row', async () => {
    renderSection({
      platform: 'darwin',
      response: makeResponse({
        platform: 'darwin-arm64',
        supported: false,
        probe: driverMissingProbe(),
        packs: [],
      }),
    })

    expect(await screen.findByText('Only available on Linux x64')).toBeTruthy()
    expect(screen.queryByText('NVIDIA CUDA runtime')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Device: Auto' }))

    expect(await screen.findByRole('radio', { name: /CoreML/ })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: /GPU \(CUDA\)/ })).toBeNull()
  })

  it('keeps win32 DirectML options', async () => {
    renderSection({
      platform: 'win32',
      response: makeResponse({
        platform: 'win32-x64',
        supported: false,
        probe: driverMissingProbe(),
        packs: [],
      }),
    })

    await screen.findByText('Only available on Linux x64')
    fireEvent.click(screen.getByRole('button', { name: 'Device: Auto' }))

    expect(await screen.findByRole('radio', { name: /DirectML/ })).toBeTruthy()
  })
})

describe('engine pack list', () => {
  it('shows name, version, license and a download button', async () => {
    renderSection({})

    const row = (await screen.findByText('NVIDIA CUDA runtime')).closest('[data-engine-pack-row]')

    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getByText('v1.31.1')).toBeTruthy()
    expect(within(row as HTMLElement).getByRole('button', { name: 'MIT' })).toBeTruthy()

    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Download' }))

    await waitFor(() => {
      expect(mocks.downloadEnginePack).toHaveBeenCalledWith('onnxruntime-cuda')
    })
  })

  it('shows progress and cancels an active download', async () => {
    renderSection({
      response: makeResponse({
        packs: [makePack({ state: 'downloading', bytesOnDisk: 100, totalBytes: 400 })],
      }),
    })

    const row = (await screen.findByText('NVIDIA CUDA runtime')).closest('[data-engine-pack-row]')

    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getByRole('progressbar')).toBeTruthy()

    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Cancel' }))

    await waitFor(() => {
      expect(mocks.cancelEnginePack).toHaveBeenCalledWith('onnxruntime-cuda')
    })
  })

  it('asks before deleting an installed pack', async () => {
    mocks.confirmAction.mockResolvedValue(true)
    renderSection({
      response: makeResponse({
        packs: [makePack({ state: 'installed', bytesOnDisk: 1000 })],
      }),
    })

    const row = (await screen.findByText('NVIDIA CUDA runtime')).closest('[data-engine-pack-row]')

    expect(row).not.toBeNull()
    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Delete' }))

    await waitFor(() => {
      expect(mocks.confirmAction).toHaveBeenCalled()
      expect(mocks.deleteEnginePack).toHaveBeenCalledWith('onnxruntime-cuda')
    })
  })

  it('shows a failed download error and offers a retry', async () => {
    renderSection({
      response: makeResponse({
        packs: [
          makePack({
            state: 'failed',
            error: 'Checksum mismatch for onnxruntime-cuda',
            errorKind: 'checksum',
          }),
        ],
      }),
    })

    expect(await screen.findByText('Checksum mismatch for onnxruntime-cuda')).toBeTruthy()

    const row = screen
      .getByText('Checksum mismatch for onnxruntime-cuda')
      .closest('[data-engine-pack-row]')

    expect(row).not.toBeNull()
    fireEvent.click(within(row as HTMLElement).getByRole('button', { name: 'Download' }))

    await waitFor(() => {
      expect(mocks.downloadEnginePack).toHaveBeenCalledWith('onnxruntime-cuda')
    })
  })

  it('reports a load failure', async () => {
    mocks.fetchEnginePacks.mockRejectedValue(new Error('offline'))
    renderSection({})

    expect(await screen.findByText('Could not load the engine packs.')).toBeTruthy()
  })
})
