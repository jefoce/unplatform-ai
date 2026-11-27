// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ToolPanelFooter } from '@/features/tools/tool-panel-footer'
import { runEntries, runMeta, type ToolRunMeta, useToolRunStore } from '@/features/tools/tool-run'
import { ToolRunContext } from '@/features/tools/tool-run-target'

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
}

interface RenderFooterParams {
  optionsKey?: string
}

function renderFooter(params: RenderFooterParams = {}) {
  const onPrimary = vi.fn()
  const onCancel = vi.fn()

  render(
    <ToolRunContext.Provider
      value={{ recordId: META.recordId, itemId: META.itemId, onClose: onCancel }}
    >
      <ToolPanelFooter
        primaryLabel="Upscale"
        isPrimaryDisabled={false}
        optionsKey={params.optionsKey ?? 'a'}
        onCancel={onCancel}
        onPrimary={onPrimary}
      />
    </ToolRunContext.Provider>,
  )

  return { onPrimary, onCancel }
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
})

afterEach(() => {
  cleanup()
})

describe('tool panel footer', () => {
  it('shows the error above the normal footer and dismisses the run on close', () => {
    showFailedRun()

    renderFooter()

    expect(screen.getByText('The tool run failed')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Upscale' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Close' }))

    expect(runEntries.size).toBe(0)
    expect(screen.queryByText('The tool run failed')).toBeNull()
    expect(screen.getByRole('button', { name: 'Upscale' })).toBeTruthy()
  })

  it('retries with the current options and clears the error on an option change', () => {
    showFailedRun()

    const first = renderFooter()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(first.onPrimary).toHaveBeenCalledTimes(1)

    cleanup()
    runEntries.clear()
    runMeta.clear()
    showFailedRun()

    const { rerender } = render(
      <ToolRunContext.Provider
        value={{ recordId: META.recordId, itemId: META.itemId, onClose: vi.fn() }}
      >
        <ToolPanelFooter
          primaryLabel="Upscale"
          isPrimaryDisabled={false}
          optionsKey="a"
          onCancel={vi.fn()}
          onPrimary={vi.fn()}
        />
      </ToolRunContext.Provider>,
    )

    rerender(
      <ToolRunContext.Provider
        value={{ recordId: META.recordId, itemId: META.itemId, onClose: vi.fn() }}
      >
        <ToolPanelFooter
          primaryLabel="Upscale"
          isPrimaryDisabled={false}
          optionsKey="b"
          onCancel={vi.fn()}
          onPrimary={vi.fn()}
        />
      </ToolRunContext.Provider>,
    )

    expect(runEntries.size).toBe(0)
  })
})
