// @vitest-environment jsdom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ToolBarOptions } from '@/features/generator/generate/ToolBarOptions'
import { restoreOptionSources, selectRestoreModel } from '@/features/tools/restore-options'
import type { ToolSources } from '@/features/tools/use-tool-sources'

import { modelDownloadStub } from './helpers/model-download-stub'

const CUSTOM_RESTORE: ToolAvailabilityEntry = {
  role: 'restore',
  engine: 'custom',
  endpointId: 'endpoint-one',
  badge: 'NVDA',
  modelId: 'core-restore',
  title: 'SeedVR2 Detail Restore',
  kind: 'image',
  maskMax: 0,
  priceUsd: 0,
  tier: null,
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

function installView(
  id: string,
  tier: ModelInstallView['tier'],
  state: ModelInstallView['state'],
  totalBytes: number,
): ModelInstallView {
  return {
    id,
    toolRole: null,
    title: id,
    tier,
    floor: 4096,
    license: { id: 'mit', url: 'https://spdx.org/licenses/mit.html' },
    licenseNotice: null,
    state,
    bytesOnDisk: state === 'installed' ? totalBytes : 0,
    totalBytes,
    error: null,
    errorKind: null,
  }
}

const BUILTIN_MODELS = [
  installView('gfpgan-1-4', 'faces', 'installed', 512 * 1024 * 1024),
  installView('nafnet-sidd', 'denoise', 'absent', 64 * 1024 * 1024),
  installView('ddcolor-tiny', 'colorize', 'absent', 32 * 1024 * 1024),
]

const { listSources } = vi.hoisted((): { listSources: ToolSources } => {
  return {
    listSources: {
      isLoading: false,
      upscaleSources: [],
      mattingSources: [],
      segmentSources: [],
      restoreSources: [],
      blurSources: [],
      smoothSources: [],
      depthSources: [],
      cleanUpSources: [],
    },
  }
})

vi.mock('@/features/tools/use-tool-sources', () => {
  return {
    useToolSources: () => {
      return listSources
    },
  }
})

vi.mock('@/features/tools/use-tool-model-download', () => {
  return {
    useToolModelDownload: () => {
      return {
        isDialogOpen: false,
        isDownloading: false,
        models: [],
        check: () => {},
        openFor: () => {},
        close: () => {},
        confirm: () => {},
        cancel: () => {},
        retry: () => {},
      }
    },
  }
})

vi.mock('@/lib/api/models', () => {
  return {
    listBuiltinModels: vi.fn(async () => {
      return BUILTIN_MODELS
    }),
  }
})

afterEach(cleanup)

function renderRestoreBar(
  onSourceChange: (source: ToolAvailabilityEntry | null) => void,
  onInputsChange: (inputs: unknown) => void = vi.fn(),
) {
  return render(
    createElement(ToolBarOptions, {
      toolKind: 'restore',
      inputs: { kind: 'faces' },
      source: null,
      sourceSize: null,
      input: null,
      hasAlpha: false,
      download: modelDownloadStub(),
      onInputsChange,
      onSourceChange,
    }),
  )
}

describe('restore picker', () => {
  it('shows built in and ComfyUI restore rows in one chip and no mode chip', async () => {
    listSources.restoreSources = [CUSTOM_RESTORE]
    renderRestoreBar(vi.fn())

    const chip = screen.getByRole('button', { name: 'Tool model' })

    expect(chip.textContent).toContain('Faces')
    expect(screen.queryByRole('button', { name: /^Restore:/ })).toBeNull()

    fireEvent.click(chip)

    expect(screen.getByText('Built in')).toBeTruthy()
    expect(screen.getByText('ComfyUI')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Faces/ })).toBeTruthy()
    expect(screen.getByRole('radio', { name: /Denoise/ })).toBeTruthy()
    expect(await screen.findByText('Download 64 MB')).toBeTruthy()
    expect(screen.getByRole('radio', { name: /SeedVR2 Detail Restore/ })).toBeTruthy()
    expect(screen.getByText('NVDA')).toBeTruthy()
  })

  it('picks a built in restore row as its engine and mode', () => {
    listSources.restoreSources = [CUSTOM_RESTORE]
    const onSourceChange = vi.fn()

    renderRestoreBar(onSourceChange)

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Denoise/ }))

    expect(onSourceChange).toHaveBeenCalledWith(
      expect.objectContaining({ engine: 'builtin', tier: 'denoise', modelId: 'nafnet-sidd' }),
    )
  })

  it('picks a ComfyUI restore row as the custom engine', () => {
    listSources.restoreSources = [CUSTOM_RESTORE]
    const onSourceChange = vi.fn()

    renderRestoreBar(onSourceChange)

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /SeedVR2 Detail Restore/ }))

    expect(onSourceChange).toHaveBeenCalledWith(
      expect.objectContaining({ engine: 'custom', modelId: 'core-restore', badge: 'NVDA' }),
    )
  })

  it('resets the restore kind when a ComfyUI row follows a built-in row', () => {
    listSources.restoreSources = [CUSTOM_RESTORE]
    const onInputsChange = vi.fn()

    renderRestoreBar(vi.fn(), onInputsChange)

    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Denoise/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Tool model' }))
    fireEvent.click(screen.getByRole('radio', { name: /SeedVR2 Detail Restore/ }))

    expect(onInputsChange).toHaveBeenLastCalledWith({ kind: 'faces' })
  })

  it('resets the restore kind when the panel picks a ComfyUI row after a built-in row', () => {
    const sources = restoreOptionSources({
      sources: [CUSTOM_RESTORE],
      models: BUILTIN_MODELS,
      media: 'image',
      hasColor: false,
    })

    const onBuiltin = vi.fn()
    const onCustom = vi.fn()
    const onKind = vi.fn()

    selectRestoreModel({
      key: 'builtin::nafnet-sidd',
      optionSources: sources,
      onBuiltin,
      onCustom,
      onKind,
    })

    expect(onKind).toHaveBeenLastCalledWith('denoise')

    selectRestoreModel({
      key: 'custom:endpoint-one:core-restore',
      optionSources: sources,
      onBuiltin,
      onCustom,
      onKind,
    })

    expect(onKind).toHaveBeenLastCalledWith('faces')
  })
})

describe('outdated restore pack', () => {
  it('marks an outdated restore pack as update available', () => {
    const sources = restoreOptionSources({
      sources: [],
      models: [installView('gfpgan-1-4', 'faces', 'outdated', 512 * 1024 * 1024)],
      media: 'image',
      hasColor: false,
    })

    const faces = sources.find((source) => {
      return source.tier === 'faces'
    })

    expect(faces?.installed).toBe(false)
    expect(faces?.outdated).toBe(true)
  })
})
