// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useMaskEditorStore } from '@/features/tools/mask/mask-editor-store'
import { MattingPopover } from '@/features/tools/matting-popover'

import { imageItem } from './helpers/image-details-fixture'

const BUILTIN: ToolAvailabilityEntry = {
  role: 'remove_background',
  engine: 'builtin',
  provider: null,
  endpointId: null,
  modelId: 'u2net',
  title: 'u2net',
  kind: 'image',
  maskMax: 0,
  tier: 'fast',
  installed: true,
  minFreeMemoryMb: 2048,
  sizeBytes: 165_687_840,
}

const CUSTOM: ToolAvailabilityEntry = {
  role: 'remove_background',
  engine: 'custom',
  provider: 'custom',
  endpointId: 'endpoint-one',
  modelId: 'custom-remover',
  title: 'Custom remover',
  kind: 'image',
  maskMax: 0,
  tier: null,
  installed: true,
  minFreeMemoryMb: null,
  sizeBytes: null,
}

interface HarnessProps {
  source?: ToolAvailabilityEntry | null
  sources?: ToolAvailabilityEntry[]
  versionId?: string | null
  isRunning?: boolean
  onSourceChange?: (source: ToolAvailabilityEntry) => void
  onEdgeChange?: (edge: 'soft' | 'hard') => void
  onRun?: () => void
}

function Harness(props: HarnessProps) {
  return (
    <MattingPopover
      kind="image"
      item={imageItem()}
      sources={props.sources ?? [BUILTIN]}
      source={props.source === undefined ? BUILTIN : props.source}
      edge="soft"
      isRunning={props.isRunning ?? false}
      progress={null}
      versionId={props.versionId ?? null}
      stamp={1}
      onSourceChange={props.onSourceChange ?? vi.fn()}
      onEdgeChange={props.onEdgeChange ?? vi.fn()}
      onDownload={vi.fn()}
      onRun={props.onRun ?? vi.fn()}
      onCancel={vi.fn()}
      onClose={vi.fn()}
    />
  )
}

afterEach(() => {
  cleanup()
  useMaskEditorStore.getState().close()
})

describe('MattingPopover', () => {
  it('defaults to the soft edge and offers the hard edge', () => {
    render(<Harness />)

    expect(screen.getByRole('radio', { name: /Soft edge/ }).getAttribute('aria-checked')).toBe(
      'true',
    )

    expect(screen.getByRole('radio', { name: /Hard edge/ }).getAttribute('aria-checked')).toBe(
      'false',
    )
  })

  it('reports an edge toggle and has no refine control', () => {
    const onEdgeChange = vi.fn<(edge: 'soft' | 'hard') => void>()

    render(<Harness onEdgeChange={onEdgeChange} />)
    fireEvent.click(screen.getByRole('radio', { name: /Hard edge/ }))

    expect(onEdgeChange).toHaveBeenCalledWith('hard')
    expect(screen.queryByText(/Refine/)).toBeNull()
  })

  it('shows the checkerboard behind a completed version', () => {
    render(<Harness versionId="version-one" />)

    expect(screen.getByRole('dialog', { name: 'Remove background' })).toBeTruthy()
    expect(document.querySelector('[data-matting-preview] [data-alpha-checker]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Refine' }))

    expect(useMaskEditorStore.getState().request?.versionId).toBe('version-one')
  })

  it('reports a source pick inside the panel', () => {
    const onSourceChange = vi.fn<(source: ToolAvailabilityEntry) => void>()

    render(<Harness sources={[BUILTIN, CUSTOM]} onSourceChange={onSourceChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Background remover model' }))
    fireEvent.click(screen.getByRole('radio', { name: /Custom remover/ }))

    expect(onSourceChange).toHaveBeenCalledWith(CUSTOM)
  })

  it('disables the run without an engine', () => {
    render(<Harness sources={[]} source={null} />)

    expect(screen.getByText('No background remover is available.')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Remove' })).toHaveProperty('disabled', true)
  })
})
