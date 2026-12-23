// @vitest-environment jsdom
/* eslint-disable max-lines, max-lines-per-function -- picker cases share one custom entry table */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  CATALOG_CHECKING_REASON,
  CATALOG_STALE_REASON,
  type CatalogEntry,
  type ModelCatalog,
} from '@/core/catalog'
import { IMAGE_PRESETS } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { ModelPicker, type ModelPickerProps } from '@/features/generator/model/ModelPicker'
import { rememberPresetTitle } from '@/features/generator/model/preset-title'
import { useGeneratorStore } from '@/features/generator/store/store'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useImagePickerDraft } from '@/features/image-generator/use-image-picker-draft'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'
import { refreshCatalog, useCatalog } from '@/lib/api/catalog'

import { getPreset } from '../src/core/presets'

vi.mock('@/lib/api/catalog', () => {
  return {
    useCatalog: vi.fn(),
    refreshCatalog: vi.fn(),
  }
})

const mockCatalog = vi.mocked(useCatalog)
const mockRefresh = vi.mocked(refreshCatalog)

const toastMock = vi.hoisted(() => {
  return { info: vi.fn(), error: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: toastMock }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

function handleNoop(): void {}

function ImagePickerHarness(props: ModelPickerProps) {
  const draft = useImagePickerDraft()

  return <ModelPicker {...props} kind="image" draft={draft} />
}

const BASE = getPreset('wan-3.0')
const IMAGE_BASE = IMAGE_PRESETS[0]

function customPreset(id: string, title: string): VideoPreset {
  return {
    ...BASE,
    id,
    title,
    family: 'custom',
    description: `${title} local model`,
    bindings: [
      {
        provider: 'custom',
        modelId: id,
        pricing: { formula: 'perRun', skuRules: [], fallback: { per_run: 0.5 } },
        transport: { image: 'base64', video: 'upload', audio: 'upload' },
      },
    ],
  }
}

function customImagePreset(id: string, title: string): ImagePreset {
  if (isNil(IMAGE_BASE)) {
    throw new Error('Missing image preset')
  }

  return {
    ...IMAGE_BASE,
    id,
    title,
    family: 'custom',
    description: `${title} local model`,
  }
}

function entry(params: {
  preset: VideoPreset | ImagePreset
  status?: CatalogEntry['status']
  reason?: string | null
  badge?: string
  perRun?: number
  priceUnit?: 'run' | 'second'
}): CatalogEntry {
  const { preset, status = 'available', reason = null, badge = 'CU1', perRun, priceUnit } = params

  return {
    modelId: preset.id,
    presetId: preset.id,
    provider: 'custom',
    status,
    reason,
    pricing: isNil(perRun)
      ? null
      : {
          skus: { per_run: perRun },
          listSkus: {},
          discount: 0,
          source: 'fallback',
          fetchedAt: '2026-01-01T00:00:00.000Z',
        },
    source: {
      kind: 'custom',
      instanceId: 'cu1',
      badge,
      workflowName: 'Wan 2.2 workflow',
      local: true,
      priceUnit,
    },
    preset,
  }
}

function catalogOf(
  entries: CatalogEntry[],
  toolModelPresetIds: readonly string[] = [],
  endpointNotices: ModelCatalog['endpointNotices'] = [],
): ModelCatalog {
  return {
    entries,
    fetchedAt: '2026-01-01T00:00:00.000Z',
    toolModelPresetIds,
    endpointNotices,
  }
}

const AVAILABLE = entry({ preset: customPreset('custom.cu1.wan22', 'Wan 2.2 I2V') })

const STALE = entry({
  preset: customPreset('custom.cu1.flux', 'Flux Dev'),
  reason: CATALOG_STALE_REASON,
})

const UNREACHABLE = entry({
  preset: customPreset('custom.cu2.sdxl', 'SDXL Turbo'),
  status: 'unverified',
  reason: 'ComfyUI is not reachable.',
  badge: 'CU2',
})

const CHECKING = entry({
  preset: customPreset('custom.cu4.checking', 'Checking Model'),
  status: 'unverified',
  reason: CATALOG_CHECKING_REASON,
  badge: 'CU4',
})

const MISSING = entry({
  preset: customPreset('custom.cu1.gone', 'Gone Workflow'),
  status: 'missing',
  reason: 'This workflow is gone from ComfyUI.',
})

const INVALID = entry({
  preset: customPreset('custom.cu1.broken', 'Broken Workflow'),
  status: 'invalid',
  reason: 'This workflow cannot run in ComfyUI.',
})

function useEntries(
  entries: CatalogEntry[],
  toolModelPresetIds: readonly string[] = [],
  endpointNotices: ModelCatalog['endpointNotices'] = [],
): void {
  mockCatalog.mockReturnValue({
    catalog: catalogOf(entries, toolModelPresetIds, endpointNotices),
    isLoading: false,
    isValidating: false,
  })
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  vi.stubGlobal('matchMedia', () => {
    return { matches: false, addEventListener: handleNoop, removeEventListener: handleNoop }
  })

  mockRefresh.mockReset()
  mockRefresh.mockResolvedValue(catalogOf([]))
  toastMock.info.mockReset()
  toastMock.error.mockReset()
  resetReuseSwaps()

  useGeneratorStore.setState({
    presetId: 'wan-3.0',
    modelTitle: null,
    modelBadge: null,
    modelIcon: 'sparkles',
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function openPicker(): HTMLElement {
  fireEvent.click(screen.getByRole('button', { name: /Model/ }))

  return screen.getByRole('dialog')
}

describe('custom model picker', () => {
  it('groups OpenRouter first and sorts custom rows by badge', () => {
    useEntries([UNREACHABLE, AVAILABLE])

    render(<ModelPicker />)
    const dialog = openPicker()

    const headings = within(dialog).getAllByText(/^(OpenRouter|ComfyUI)$/)

    expect(
      headings.map((node) => {
        return node.textContent
      }),
    ).toEqual(['OpenRouter', 'ComfyUI'])

    const heading = within(dialog).getByText('ComfyUI')
    const section = heading.parentElement

    if (isNil(section)) {
      throw new Error('ComfyUI group missing')
    }

    const rows = within(section).getAllByRole('button', { pressed: false })

    expect(rows[0]?.textContent).toContain('CU1')
    expect(rows[1]?.textContent).toContain('CU2')
  })

  it('shows the badge and a stale warning icon without a description', () => {
    const handleSelect = vi.fn()

    useEntries([AVAILABLE, STALE])

    render(<ModelPicker onSelect={handleSelect} />)
    const dialog = openPicker()

    expect(within(dialog).queryByText('Wan 2.2 I2V local model')).toBeNull()
    expect(within(dialog).getAllByText('CU1').length).toBeGreaterThan(0)

    const staleRow = within(dialog).getByRole('button', { name: /Flux Dev/ })

    expect(within(staleRow).queryByText('Flux Dev local model')).toBeNull()
    expect(within(staleRow).queryByText(STALE.reason ?? '')).toBeNull()

    const alert = within(staleRow).getByLabelText(STALE.reason ?? '')

    expect(alert.getAttribute('aria-label')).toBe(STALE.reason)
    expect(alert.tabIndex).toBe(0)
    expect((staleRow as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(staleRow)

    expect(handleSelect).toHaveBeenCalledWith(STALE.presetId)
  })

  it('shows the stale fix hint on the selected model card', () => {
    useEntries([STALE])

    render(<ModelPicker selectedId={STALE.presetId} />)

    expect(screen.getByLabelText(CATALOG_STALE_REASON)).toBeTruthy()
  })

  it('drops the stale warning when the same model turns ready', () => {
    const ready = entry({ preset: customPreset(STALE.presetId, 'Flux Dev') })

    useEntries([STALE])

    const view = render(<ModelPicker />)

    expect(within(openPicker()).getByLabelText(STALE.reason ?? '')).toBeTruthy()

    useEntries([ready])
    view.rerender(<ModelPicker />)

    expect(within(screen.getByRole('dialog')).queryByLabelText(STALE.reason ?? '')).toBeNull()
  })

  it('disables an unreachable row and keeps a missing row marked not served', () => {
    useEntries([AVAILABLE, UNREACHABLE, MISSING])

    render(<ModelPicker />)
    const dialog = openPicker()

    const unreachable = within(dialog).getByRole('button', { name: /SDXL Turbo/ })
    const title = unreachable.querySelector('span.truncate')
    const badge = unreachable.querySelector('[data-endpoint-badge]')

    expect((unreachable as HTMLButtonElement).disabled).toBe(true)
    expect(unreachable.textContent).toContain('(unreachable)')
    expect(within(unreachable).queryByText(UNREACHABLE.reason ?? '')).toBeNull()
    expect(title?.getAttribute('title')).toBe(UNREACHABLE.reason)
    expect(badge?.closest('[data-model-icon]')).not.toBeNull()
    expect(title?.closest('[data-model-icon]')).toBeNull()

    const missing = within(dialog).getByRole('button', { name: /Gone Workflow/ })

    expect((missing as HTMLButtonElement).disabled).toBe(true)
    expect(missing.textContent).toContain('Not served right now')
    expect(within(dialog).getByText(/Gone Workflow/)).toBeTruthy()
  })

  it('shows the connected empty endpoint hint in the picker', () => {
    const message = 'Connected, but ComfyUI serves no models. Check the UPAI workflows in ComfyUI.'

    useEntries([], [], [{ endpointId: 'cu1', badge: 'CU1', message }])

    render(<ModelPicker />)

    expect(within(openPicker()).getByText(message)).toBeTruthy()
  })

  it('disables a checking row without a reason line or note', () => {
    useEntries([CHECKING])

    render(<ModelPicker />)
    const dialog = openPicker()
    const checking = within(dialog).getByRole('button', { name: /Checking Model/ })

    expect(checking.matches(':disabled')).toBe(true)
    expect(checking.textContent).not.toContain('Checking ComfyUI')
    expect(checking.textContent).not.toContain('(unreachable)')
  })

  it('disables an unreachable row in the image picker', () => {
    const preset = customImagePreset('custom.cu2.image', 'SDXL Image')

    const unreachable = entry({
      preset,
      status: 'unverified',
      reason: 'ComfyUI is not reachable.',
      badge: 'CU2',
    })

    useEntries([unreachable])

    render(<ImagePickerHarness models={[]} />)
    const dialog = openPicker()
    const row = within(dialog).getByRole('button', { name: /SDXL Image/ })

    expect((row as HTMLButtonElement).disabled).toBe(true)
    expect(row.textContent).toContain('(unreachable)')
    expect(within(row).queryByText(unreachable.reason ?? '')).toBeNull()
    expect(row.querySelector('span.truncate')?.getAttribute('title')).toBe(unreachable.reason)
  })

  it('uses the endpoint perRun override and hides a local zero price', () => {
    useEntries([
      entry({ preset: customPreset('custom.cu1.override', 'Override Model'), perRun: 2 }),
      entry({ preset: customPreset('custom.cu1.free', 'Free Model'), perRun: 0 }),
    ])

    render(<ModelPicker />)
    const dialog = openPicker()

    expect(within(dialog).getByText('$2.00 / run')).toBeTruthy()
    expect(within(dialog).queryByText('$0.00 / run')).toBeNull()
    expect(within(dialog).queryByText('$0.50 / run')).toBeNull()
  })

  it('keeps a missing selected model in the trigger with its snapshot title', () => {
    useEntries([MISSING])

    render(<ModelPicker selectedId={MISSING.presetId} />)

    expect(screen.getByRole('button', { name: /Model/ }).textContent).toContain(
      '[CU1] Gone Workflow',
    )
  })

  it('replaces a stored tool model with the default model and toasts', async () => {
    const toolId = 'custom.cu1.core-upscale-video'

    useEntries([AVAILABLE], [toolId])

    useGeneratorStore.setState({
      presetId: toolId,
      modelTitle: 'SeedVR2 7B',
      modelBadge: 'CU1',
    })

    render(<ModelPicker />)

    await waitFor(() => {
      expect(useGeneratorStore.getState().presetId).toBe('wan-3.0')
    })

    expect(toastMock.info).toHaveBeenCalledTimes(1)
  })

  it('shows the saved title and badge while the catalog loads', () => {
    mockCatalog.mockReturnValue({
      catalog: undefined,
      isLoading: true,
      isValidating: false,
    })

    useGeneratorStore.setState({
      presetId: 'custom.cu1.minimax',
      modelTitle: 'MiniMax H3',
      modelBadge: 'CU1',
    })

    render(<ModelPicker />)

    const trigger = screen.getByRole('button', { name: /Model/ })

    expect(trigger.textContent).toContain('[CU1] MiniMax H3')
    expect(trigger.textContent).not.toContain('custom.cu1.minimax')
  })

  it('shows a loading label when no title is saved', () => {
    mockCatalog.mockReturnValue({
      catalog: undefined,
      isLoading: true,
      isValidating: false,
    })

    useGeneratorStore.setState({
      presetId: 'custom.cu1.minimax',
      modelTitle: null,
      modelBadge: null,
    })

    render(<ModelPicker />)

    const trigger = screen.getByRole('button', { name: /Model/ })

    expect(trigger.textContent).toContain('Loading model…')
    expect(trigger.textContent).not.toContain('custom.cu1.minimax')
  })

  it('shows an unavailable label for a missing model after the catalog loads', () => {
    useEntries([])

    useGeneratorStore.setState({
      presetId: 'custom.cu1.gone',
      modelTitle: null,
      modelBadge: null,
    })

    render(<ModelPicker />)

    const trigger = screen.getByRole('button', { name: /Model/ })

    expect(trigger.textContent).toContain('Model unavailable')
    expect(trigger.textContent).not.toContain('custom.cu1.gone')
  })

  it('keeps a renamed selected model in the trigger with its remembered title', () => {
    const oldId = 'custom.cu1.renamed-old'
    const newId = 'custom.cu1.renamed-new'

    rememberPresetTitle(oldId, 'Old Wan Workflow')
    useEntries([entry({ preset: customPreset(newId, 'New Wan Workflow') })])

    render(<ModelPicker selectedId={oldId} />)

    expect(screen.getByRole('button', { name: /Model/ }).textContent).toContain('Old Wan Workflow')
  })

  it('offers the renamed model for selection', () => {
    const handleSelect = vi.fn()
    const newId = 'custom.cu1.renamed-pick'

    useEntries([entry({ preset: customPreset(newId, 'New Wan Workflow') })])

    render(<ModelPicker onSelect={handleSelect} />)

    fireEvent.click(within(openPicker()).getByRole('button', { name: /New Wan Workflow/ }))

    expect(handleSelect).toHaveBeenCalledWith(newId)
  })

  it('shows the saved image title while the image catalog loads', () => {
    mockCatalog.mockReturnValue({
      catalog: undefined,
      isLoading: true,
      isValidating: false,
    })

    useImageGeneratorStore.setState({
      presetId: 'custom.cu1.image',
      modelTitle: 'SDXL Image',
      modelBadge: 'CU1',
    })

    render(<ImagePickerHarness models={[]} />)

    const trigger = screen.getByRole('button', { name: /SDXL Image/ })

    expect(trigger.textContent).toContain('[CU1] SDXL Image')
    expect(trigger.textContent).not.toContain('custom.cu1.image')
  })

  it('refetches the catalog on open and forces it from the refresh button', async () => {
    useEntries([AVAILABLE])

    render(<ModelPicker />)
    openPicker()

    expect(mockRefresh).toHaveBeenCalledTimes(1)
    expect(mockRefresh).toHaveBeenLastCalledWith({ isForce: false })

    const refresh = screen.getByRole('button', { name: 'Refresh models' })

    await waitFor(() => {
      expect((refresh as HTMLButtonElement).disabled).toBe(false)
    })

    fireEvent.click(refresh)

    expect(mockRefresh).toHaveBeenCalledTimes(2)
    expect(mockRefresh).toHaveBeenLastCalledWith({ isForce: true })
  })

  it('shows the refresh error when the endpoint is unreachable', async () => {
    useEntries([AVAILABLE])

    mockRefresh.mockResolvedValue({
      ...catalogOf([]),
      refreshError: 'ComfyUI is not reachable.',
    })

    render(<ModelPicker />)
    openPicker()

    const refresh = screen.getByRole('button', { name: 'Refresh models' })

    await waitFor(() => {
      expect((refresh as HTMLButtonElement).disabled).toBe(false)
    })

    fireEvent.click(refresh)

    await waitFor(() => {
      expect(toastMock.error).toHaveBeenCalledWith('ComfyUI is not reachable.')
    })
  })

  it('marks the active video tool row as selected', () => {
    useEntries([AVAILABLE])

    render(<ModelPicker activeTool="upscale" onSelectTool={handleNoop} />)
    fireEvent.click(screen.getByRole('button', { name: /Upscale/ }))
    const dialog = screen.getByRole('dialog')
    const tool = dialog.querySelector('[data-tool-picker-row="upscale"]')

    expect(tool?.getAttribute('aria-pressed')).toBe('true')
  })

  it('marks the active image tool row as selected', () => {
    useEntries([AVAILABLE])
    useImageGeneratorStore.setState({ presetId: 'gemini-3.1-flash-image' })

    render(<ImagePickerHarness activeTool="upscale" onSelectTool={handleNoop} />)
    fireEvent.click(screen.getByRole('button', { name: /Upscale/ }))
    const dialog = screen.getByRole('dialog')
    const tool = dialog.querySelector('[data-tool-picker-row="upscale"]')

    expect(tool?.getAttribute('aria-pressed')).toBe('true')
  })
})

describe('custom model invalid rows', () => {
  it('shows an invalid row as muted and disabled with a visible reason', () => {
    useEntries([INVALID])

    render(<ModelPicker />)
    const dialog = openPicker()
    const invalid = within(dialog).getByRole('button', { name: /Broken Workflow/ })

    expect((invalid as HTMLButtonElement).disabled).toBe(true)
    expect(invalid.className).toContain('opacity-50')
    expect(within(invalid).getByText(INVALID.reason ?? '')).toBeTruthy()
  })
})

describe('custom model price units', () => {
  it('labels a per-second price with / s and a per-run price with / run', () => {
    useEntries([
      entry({
        preset: customPreset('custom.cu1.second', 'Second Model'),
        perRun: 2,
        priceUnit: 'second',
      }),
      entry({ preset: customPreset('custom.cu1.run', 'Run Model'), perRun: 2 }),
    ])

    render(<ModelPicker />)
    const dialog = openPicker()

    expect(within(dialog).getByText('$2.00 / s')).toBeTruthy()
    expect(within(dialog).getByText('$2.00 / run')).toBeTruthy()
  })
})
