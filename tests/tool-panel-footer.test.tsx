// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'
import { ToolRunContext } from '@/features/tools/tool-run-target'
import type { ToolRunMeta } from '@/features/tools/tool-run-types'
import { ToolPanelFooter } from '@/features/tools/ToolPanelFooter'

import { required } from './helpers/required'
import { makeTool } from './helpers/tools-fixture'

vi.mock('@/lib/api/tools', () => {
  return {
    cancelTool: vi.fn(),
    createTool: vi.fn(),
    getTool: vi.fn(),
    removeTool: vi.fn(async () => {}),
  }
})

const META: ToolRunMeta = {
  recordId: 'record-1',
  itemId: 'item-1',
  kind: 'upscale',
  label: 'Upscale',
  body: {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-1', outputId: 'item-1' },
    fromVersionId: null,
    inputs: { scale: 2 },
  },
}

function showFailedRun(): void {
  runMeta.set('run-1', META)

  useToolRunStore.getState().update('run-1', {
    record: null,
    error: new Error('The tool run failed'),
    isDone: true,
  })

  setToolActivity({
    toolKind: 'upscale',
    recordId: META.recordId,
    activity: { phase: 'failed', message: 'The tool run failed', updatedAt: 0 },
  })
}

function showActiveRun(progress: number | null): void {
  runMeta.set('run-1', META)

  useToolRunStore.getState().update('run-1', {
    record: makeTool({ status: 'running', progress: progress ?? undefined }),
    error: null,
    isDone: false,
  })

  setToolActivity({
    toolKind: 'upscale',
    recordId: META.recordId,
    activity: { phase: 'running', percent: progress ?? undefined, updatedAt: 0 },
  })
}

interface RenderFooterParams {
  optionsKey?: string
  priceUsd?: number | null
}

function footer(
  optionsKey: string,
  onPrimary: () => void,
  onCancel: () => void,
  priceUsd: number | null = null,
) {
  return (
    <ToolRunContext.Provider
      value={{
        recordId: META.recordId,
        itemId: META.itemId,
        toolKind: META.kind,
        onClose: onCancel,
      }}
    >
      <ToolPanelFooter
        primaryLabel="Upscale"
        isPrimaryDisabled={false}
        priceUsd={priceUsd}
        optionsKey={optionsKey}
        onCancel={onCancel}
        onPrimary={onPrimary}
      />
    </ToolRunContext.Provider>
  )
}

function renderFooter(params: RenderFooterParams = {}) {
  const onPrimary = vi.fn()
  const onCancel = vi.fn()

  const view = render(
    footer(params.optionsKey ?? 'a', onPrimary, onCancel, params.priceUsd ?? null),
  )

  return { container: view.container, onPrimary, onCancel }
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  useToolActivityStore.setState({ byKey: {} })
})

afterEach(() => {
  cleanup()
})

describe('tool panel footer', () => {
  it('renders exactly one primary button for a failed run and closes on cancel', () => {
    showFailedRun()

    const { onCancel } = renderFooter()
    const chip = screen.getByRole('button', { name: '1 errors' })

    expect(chip.textContent).toBe('1')
    expect(screen.queryByText('The tool run failed')).toBeNull()

    fireEvent.click(chip)

    expect(screen.getByText('The tool run failed')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Generate' })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(runEntries.size).toBe(0)
    expect(screen.queryByText('The tool run failed')).toBeNull()
  })

  it('keeps the tool error out of the action row beside Generate', () => {
    showFailedRun()

    const { container } = renderFooter()
    const actionRow = required(container.querySelector('[data-tool-panel-footer]'), 'action row')

    expect(screen.getByRole('button', { name: '1 errors' })).toBeTruthy()
    expect(actionRow.querySelector('[data-error-indicator]')).toBeNull()
  })

  it('runs again with the current options from the one primary button', () => {
    showFailedRun()

    const { onPrimary } = renderFooter()

    fireEvent.click(screen.getByRole('button', { name: 'Generate' }))

    expect(onPrimary).toHaveBeenCalledTimes(1)
    expect(runEntries.size).toBe(0)
  })

  it('shows no run progress spinner or percent after start', () => {
    showActiveRun(40)
    renderFooter()

    expect(screen.queryByRole('img')).toBeNull()
    expect(screen.queryByRole('status')).toBeNull()
    expect(screen.queryByText(/40%/)).toBeNull()
    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy()
  })

  it('uses the shared uppercase Generate label and paid engine price', () => {
    renderFooter({ priceUsd: 0.25 })

    const label = document.querySelector('[data-action-label]')
    const price = document.querySelector('[data-price-block]')

    expect(label?.textContent).toBe('Generate')
    expect(label?.className).toContain('uppercase')
    expect(price?.textContent).toContain('$0.25')
  })

  it('keeps Cancel on the left of the primary action', () => {
    renderFooter()

    const cancel = document.querySelector('[data-tool-cancel]')
    const primary = document.querySelector('[data-tool-primary]')

    if (cancel === null || primary === null) {
      throw new Error('The footer is missing a button')
    }

    expect(cancel.compareDocumentPosition(primary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('clears the error when an option changes', () => {
    showFailedRun()

    const onPrimary = vi.fn()
    const onCancel = vi.fn()
    const { rerender } = render(footer('a', onPrimary, onCancel))

    rerender(footer('b', onPrimary, onCancel))

    expect(runEntries.size).toBe(0)
    expect(screen.queryByText('The tool run failed')).toBeNull()
  })
})
