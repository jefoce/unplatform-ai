// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { openMaskEditor, useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MattingPopover } from '@/features/tools/matting-popover'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'

import { videoItem } from '../src/lib/feed/output-items'
import { record } from './helpers/history'
import { imageItem } from './helpers/image-details-fixture'

function downloadStub(): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: vi.fn(),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
  }
}

const BUILTIN: ToolAvailabilityEntry = {
  role: 'remove_background',
  engine: 'builtin',
  endpointId: null,
  modelId: 'u2net',
  title: 'u2net',
  kind: 'image',
  maskMax: 0,
  priceUsd: null,
  tier: 'fast',
  installed: true,
  outdated: false,
  minFreeMemoryMb: 2048,
  sizeBytes: 165_687_840,
  toolOptions: [],
  restore: null,
  fps: null,
}

const CUSTOM: ToolAvailabilityEntry = {
  role: 'remove_background',
  engine: 'custom',
  endpointId: 'endpoint-one',
  modelId: 'custom-remover',
  title: 'Custom remover',
  kind: 'image',
  maskMax: 0,
  priceUsd: null,
  tier: null,
  installed: true,
  outdated: false,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

const hook = vi.hoisted(() => {
  return {
    panel: {},
  }
})

vi.mock('@/features/tools/panels/use-matting-panel', () => {
  return {
    useMattingPanel: () => {
      return hook.panel
    },
  }
})

interface HarnessProps {
  source?: ToolAvailabilityEntry | null
  sources?: ToolAvailabilityEntry[]
  versionId?: string | null
  layout?: 'panel' | 'bar'
  item?: Parameters<typeof MattingPopover>[0]['item']
  onSourceChange?: (source: ToolAvailabilityEntry) => void
  onEdgeChange?: (edge: 'soft' | 'hard') => void
}

function renderPanel(props: HarnessProps = {}) {
  hook.panel = {
    matting: {
      versionId: props.versionId ?? null,
      edge: 'soft',
      stamp: 1,
      progress: null,
      isRunning: false,
      isDialogOpen: false,
      dialogModelId: null,
      onDialogOpenChange: vi.fn(),
      onModelReady: vi.fn(),
      setEdge: vi.fn(),
      applyEdge: vi.fn(),
      cancel: vi.fn(),
      openDownload: vi.fn(),
    },
    role: 'remove_background',
    sources: props.sources ?? [BUILTIN],
    source: props.source === undefined ? BUILTIN : props.source,
    download: downloadStub(),
    canRefine: Boolean(props.versionId),
    progressLabel: 'Working…',
    onSourceChange: props.onSourceChange ?? vi.fn(),
    onEdgeChange: props.onEdgeChange ?? vi.fn(),
    onRun: vi.fn(),
    onCancel: vi.fn(),
    onDownload: vi.fn(),
    extraOptions: [],
    optionValues: {},
    handleOptionChange: vi.fn(),
    onRefine: () => {
      openMaskEditor(imageItem(), props.versionId ?? undefined)
    },
  }

  render(
    <MattingPopover
      item={props.item ?? imageItem()}
      versionId={null}
      layout={props.layout}
      onClose={vi.fn()}
    />,
  )
}

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  useMaskEditorStore.getState().close()
})

describe('MattingPopover', () => {
  it('defaults to the soft edge and offers the hard edge', () => {
    renderPanel()

    expect(screen.getByRole('radio', { name: /Soft edge/ }).getAttribute('aria-checked')).toBe(
      'true',
    )

    expect(screen.getByRole('radio', { name: /Hard edge/ }).getAttribute('aria-checked')).toBe(
      'false',
    )
  })

  it('shows only the edges a custom engine declares', () => {
    const softOnly: ToolAvailabilityEntry = {
      ...CUSTOM,
      toolOptions: [{ name: 'remove_background.edge', kind: 'choice', choices: ['soft'] }],
    }

    renderPanel({ sources: [BUILTIN, softOnly], source: softOnly })

    expect(screen.getByRole('radio', { name: /Soft edge/ })).toBeTruthy()
    expect(screen.queryByRole('radio', { name: /Hard edge/ })).toBeNull()
  })

  it('reports an edge toggle and has no refine control', () => {
    const onEdgeChange = vi.fn<(edge: 'soft' | 'hard') => void>()

    renderPanel({ onEdgeChange })
    fireEvent.click(screen.getByRole('radio', { name: /Hard edge/ }))

    expect(onEdgeChange).toHaveBeenCalledWith('hard')
    expect(screen.queryByText(/Refine/)).toBeNull()
  })

  it('shows the checkerboard behind a completed version', () => {
    renderPanel({ versionId: 'version-one' })

    expect(screen.getByRole('dialog', { name: 'Remove background' })).toBeTruthy()
    expect(document.querySelector('[data-matting-preview] [data-alpha-checker]')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Refine' }))

    expect(useMaskEditorStore.getState().request?.versionId).toBe('version-one')
  })

  it('plays a completed video through the shared player', () => {
    renderPanel({ versionId: 'version-one', item: videoItem(record('video-1')) })

    expect(document.querySelector('[data-matting-preview] video[controls]')).toBeNull()
    expect(screen.getByRole('button', { name: 'Play video' })).toBeTruthy()
  })

  it('reports a source pick inside the panel', () => {
    const onSourceChange = vi.fn<(source: ToolAvailabilityEntry) => void>()

    renderPanel({ sources: [BUILTIN, CUSTOM], onSourceChange })
    fireEvent.click(screen.getByRole('button', { name: 'Background remover model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Custom remover/ }))

    expect(onSourceChange).toHaveBeenCalledWith(CUSTOM)
  })

  it('disables the run without an engine', () => {
    renderPanel({ sources: [], source: null })

    expect(screen.getByText('No background remover is available.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Generate' })).toHaveProperty('disabled', true)
  })

  it('reads Generate on the action', () => {
    renderPanel({ layout: 'bar', item: videoItem(record('video-1')) })

    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  it('renders the same sections in the compact bar layout', () => {
    renderPanel({ layout: 'bar' })

    const panel = document.querySelector('[data-matting-popover]')

    expect(panel?.className).toContain('flex flex-wrap')
    expect(panel?.className).not.toContain('w-72')
    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy()
  })
})
