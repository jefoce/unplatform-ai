// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import { EditStripRunRow } from '@/features/history/details/EditStripRunRow'
import type { ToolRunView } from '@/features/tools/tool-run-types'

function view(overrides: Partial<ToolRunView>): ToolRunView {
  return {
    id: 'run-one',
    recordId: 'record-1',
    itemId: 'output-1',
    kind: 'upscale',
    label: 'Upscale 2x',
    status: 'running',
    progress: null,
    etaSeconds: null,
    waitingFor: null,
    error: null,
    outcome: null,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    inputs: { scale: 2, modelId: 'realesr-x4v3' },
    binding: null,
    provider: null,
    size: null,
    estimatedUsd: null,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    isInterrupted: false,
    isWaiting: false,
    canCancel: true,
    ...overrides,
  }
}

afterEach(cleanup)

describe('running version row', () => {
  it('shows the label and percent when progress is known', () => {
    render(
      <EditStripRunRow
        run={view({ progress: 42 })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('Upscale 2x')).toBeDefined()
    expect(screen.getByText('from V4 · 42%')).toBeDefined()
    expect(screen.getByRole('img', { name: 'Upscale 2x progress 42%' })).toBeDefined()
    expect(document.querySelector('[data-edit-run="run-one"]')).not.toBeNull()
  })
})

describe('moving version row percent', () => {
  it('moves the ring percent with real progress', () => {
    const { rerender } = render(
      <EditStripRunRow
        run={view({ progress: 15 })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('img', { name: 'Upscale 2x progress 15%' })).toBeDefined()
    expect(screen.getByText('from V4 · 15%')).toBeDefined()

    rerender(
      <EditStripRunRow
        run={view({ progress: 68 })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('img', { name: 'Upscale 2x progress 68%' })).toBeDefined()
    expect(screen.getByText('from V4 · 68%')).toBeDefined()
  })
})

describe('unknown version row progress', () => {
  it('shows a spinner with no percent when progress is unknown', () => {
    render(
      <EditStripRunRow
        run={view({})}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.queryByRole('img', { name: /progress/ })).toBeNull()
    expect(screen.getByRole('status')).toBeDefined()
    expect(screen.queryByText(/%/)).toBeNull()
  })
})

describe('waiting version row', () => {
  it('shows the running tool while it waits', () => {
    render(
      <EditStripRunRow
        run={view({ status: 'waiting', isWaiting: true, waitingFor: 'Restore' })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('Waiting for Restore')).toBeDefined()
  })

  it('cancels the run from the row action', () => {
    const onCancel = vi.fn()

    render(
      <EditStripRunRow
        run={view({})}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={onCancel}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Upscale 2x' }))

    expect(onCancel).toHaveBeenCalledWith('run-one')
  })
})

describe('run row selection', () => {
  it('selects the run from the row body', () => {
    const onOpen = vi.fn()

    render(
      <EditStripRunRow
        run={view({})}
        fromNumber={4}
        isCurrent
        onOpen={onOpen}
        onCancel={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'View Upscale 2x run' }))

    expect(onOpen).toHaveBeenCalledWith('run-one')
    expect(document.querySelector('[data-edit-run-current="true"]')).not.toBeNull()
  })

  it('shows the stopped text and a Run again action for an app-closed run', () => {
    render(
      <EditStripRunRow
        run={view({
          status: 'cancelled',
          isCancelled: true,
          isInterrupted: true,
          isFailed: true,
          error: new Error(TOOL_STOPPED_MESSAGE),
        })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText(TOOL_STOPPED_MESSAGE)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Run again Upscale 2x' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Dismiss Upscale 2x' })).toBeDefined()
  })
})

describe('failed version row', () => {
  it('shows the failure reason with Retry and Dismiss', () => {
    const reason = "The Faces model didn't match its checksum. Download it again."

    render(
      <EditStripRunRow
        run={view({
          status: 'failed',
          isDone: true,
          isFailed: true,
          error: new Error(reason),
        })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText(reason)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Retry Upscale 2x' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Dismiss Upscale 2x' })).toBeDefined()
  })
})

describe('no-faces version row', () => {
  it('shows a no-faces info row with Dismiss and no Retry', () => {
    render(
      <EditStripRunRow
        run={view({
          status: 'completed',
          isDone: true,
          outcome: 'no-faces',
        })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('Faces: no faces found')).toBeDefined()
    expect(screen.getByRole('button', { name: 'Dismiss Upscale 2x' })).toBeDefined()
    expect(screen.queryByRole('button', { name: /Retry/ })).toBeNull()
  })
})

describe('run row model source', () => {
  it('shows the Quality model from the run inputs', () => {
    render(
      <EditStripRunRow
        run={view({ inputs: { scale: 2, modelId: 'upscale-quality' } })}
        fromNumber={4}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('Quality · 2x')).toBeDefined()
  })

  it('shows the custom engine model from the binding', () => {
    render(
      <EditStripRunRow
        run={view({
          kind: 'restore',
          role: 'restore',
          engine: 'custom',
          inputs: { kind: 'faces' },
          binding: {
            provider: 'custom',
            endpointId: 'ep-one',
            modelId: 'seedvr2-3b',
            pricing: { mode: 'model', usd: 0 },
          },
        })}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('seedvr2-3b')).toBeDefined()
  })
})
