// @vitest-environment jsdom

import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UPSCALE_SCALES, upscaleTargetsFor } from '@/core/edits/tool-availability'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { blurLabel } from '@/features/generator/generate/blur-label'
import { sourcesForTool } from '@/features/generator/generate/tool-bar-sources'
import { useImageToolModeStore } from '@/features/image-generator/image-tool-mode-store'
import { ToolBarOptions } from '@/features/image-generator/ToolBarOptions'
import type { ToolSources } from '@/features/tools/use-tool-sources'

import { modelDownloadStub } from './helpers/model-download-stub'

const CLEAN_UP_ENTRY: ToolAvailabilityEntry = {
  role: 'clean_up',
  engine: 'builtin',
  endpointId: null,
  modelId: 'migan-512',
  title: 'Fast',
  kind: 'image',
  maskMax: 1,
  priceUsd: null,
  tier: 'fast',
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

function sourcesWithCleanUp(entry: ToolAvailabilityEntry): ToolSources {
  return {
    isLoading: false,
    upscaleSources: [],
    mattingSources: [],
    segmentSources: [],
    restoreSources: [],
    blurSources: [],
    smoothSources: [],
    depthSources: [],
    cleanUpSources: [entry],
  }
}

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

const CUSTOM_ENTRY: ToolAvailabilityEntry = {
  ...CLEAN_UP_ENTRY,
  engine: 'custom',
  endpointId: 'endpoint-one',
  badge: 'NVDA',
  modelId: 'seedvr2-3b',
  title: 'SeedVR2 3B',
  tier: null,
}

afterEach(cleanup)

function renderCleanUpChips(inputs: null, source: ToolAvailabilityEntry = CLEAN_UP_ENTRY) {
  return render(
    createElement(ToolBarOptions, {
      toolKind: 'clean_up',
      inputs,
      source,
      sourceSize: null,
      input: null,
      hasAlpha: false,
      download: modelDownloadStub(),
      onInputsChange: () => {},
      onSourceChange: () => {},
    }),
  )
}

describe('tool bar option chips', () => {
  it('labels the blur chip with the focus plane', () => {
    expect(blurLabel(40, undefined)).toBe('Blur 40 \u00b7 Focus Auto')
    expect(blurLabel(40, 30)).toBe('Blur 40 \u00b7 Focus 30')
  })

  it('maps clean up to its engine list', () => {
    expect(sourcesForTool(sourcesWithCleanUp(CLEAN_UP_ENTRY), 'clean_up')).toEqual([CLEAN_UP_ENTRY])
  })

  it('renders the model chip when clean up inputs are absent', () => {
    listSources.cleanUpSources = [CLEAN_UP_ENTRY]
    renderCleanUpChips(null)

    expect(screen.getByRole('button', { name: 'Tool model' })).toBeTruthy()
    expect(screen.getByText('Fast')).toBeTruthy()
  })

  it('shows the custom model name with its endpoint badge in front and no ComfyUI prefix', () => {
    listSources.cleanUpSources = [CUSTOM_ENTRY]
    renderCleanUpChips(null, CUSTOM_ENTRY)

    const chip = screen.getByRole('button', { name: 'Tool model' })
    const text = chip.textContent ?? ''
    const badge = chip.querySelector('[data-endpoint-badge]')

    expect(badge?.textContent).toBe('NVDA')
    expect(text).toContain('SeedVR2 3B')
    expect(text).not.toContain('ComfyUI · ')
    expect(text.indexOf('NVDA')).toBeGreaterThan(-1)
    expect(text.indexOf('NVDA')).toBeLessThan(text.indexOf('SeedVR2 3B'))
  })
})

describe('tool bar option state', () => {
  it('renders and stores extra options declared by a custom engine', () => {
    const engine: ToolAvailabilityEntry = {
      ...CUSTOM_ENTRY,
      role: 'upscale',
      toolOptions: [
        { name: 'upscale.scale', kind: 'choice', choices: ['x2', 'x4'], default: 'x2' },
        {
          name: 'quality',
          kind: 'choice',
          label: 'Quality',
          choices: ['fast', 'high'],
          default: 'fast',
        },
      ],
    }

    const changes: unknown[] = []

    useImageToolModeStore.setState({ optionValuesBySource: {} })
    listSources.upscaleSources = [engine]

    render(
      createElement(ToolBarOptions, {
        toolKind: 'upscale',
        inputs: { scale: 2 },
        source: engine,
        sourceSize: null,
        input: null,
        hasAlpha: false,
        download: modelDownloadStub(),
        onInputsChange: (next: unknown) => {
          changes.push(next)
        },
        onSourceChange: () => {},
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Target: 2x' }))
    fireEvent.click(screen.getByRole('radio', { name: /^4x/ }))

    expect(changes).toEqual([{ scale: 4 }])

    fireEvent.click(screen.getByRole('button', { name: 'Quality' }))
    fireEvent.click(screen.getByRole('radio', { name: 'high' }))

    expect(useImageToolModeStore.getState().optionValuesBySource).toEqual({
      'custom:endpoint-one:seedvr2-3b': { quality: 'high' },
    })
  })

  it('keeps the full depth labels on the image bar', () => {
    useImageToolModeStore.setState({ optionValuesBySource: {} })
    listSources.depthSources = []

    render(
      createElement(ToolBarOptions, {
        toolKind: 'depth_map',
        inputs: { invert: false, detail: 'standard' },
        source: null,
        sourceSize: null,
        input: null,
        hasAlpha: false,
        download: modelDownloadStub(),
        onInputsChange: () => {},
        onSourceChange: () => {},
      }),
    )

    expect(screen.getByRole('button', { name: 'Detail: Standard' }).textContent).toBe('Standard')

    expect(screen.getByRole('button', { name: 'Depth: Near bright' }).textContent).toBe(
      'Near bright',
    )
  })

  it('blocks 4x when the upscale result passes the pixel cap', () => {
    expect(
      upscaleTargetsFor({
        size: { width: 16384, height: 4096 },
        scales: UPSCALE_SCALES,
        media: 'image',
      }),
    ).toEqual([
      { scale: 2, enabled: true, reason: null },
      { scale: 4, enabled: false, reason: 'Result would be too large' },
    ])
  })
})
