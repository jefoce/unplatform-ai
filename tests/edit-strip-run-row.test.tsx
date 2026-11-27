// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EditStripRunRow } from '@/features/history/details/EditStripRunRow'
import type { ToolRunView } from '@/features/tools/tool-run-status'

function view(overrides: Partial<ToolRunView>): ToolRunView {
  return {
    id: 'run-one',
    recordId: 'record-1',
    itemId: 'output-1',
    kind: 'upscale',
    label: 'Upscale 2x',
    status: 'running',
    progress: null,
    waitingFor: null,
    error: null,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    isWaiting: false,
    canCancel: true,
    ...overrides,
  }
}

afterEach(cleanup)

describe('running version row', () => {
  it('shows the label and percent when progress is known', () => {
    render(<EditStripRunRow run={view({ progress: 42 })} fromNumber={4} onCancel={vi.fn()} />)

    expect(screen.getByText('Upscale 2x')).toBeDefined()
    expect(screen.getByText('from V4 · 42%')).toBeDefined()
    expect(screen.getByRole('img', { name: 'Upscale 2x progress 42%' })).toBeDefined()
    expect(document.querySelector('[data-edit-run="run-one"]')).not.toBeNull()
  })

  it('shows a spinner when no progress is known', () => {
    render(<EditStripRunRow run={view({})} fromNumber={4} onCancel={vi.fn()} />)

    expect(screen.queryByRole('img', { name: /progress/ })).toBeNull()
  })

  it('shows the running tool while it waits', () => {
    render(
      <EditStripRunRow
        run={view({ status: 'waiting', isWaiting: true, waitingFor: 'Restore' })}
        fromNumber={4}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText('Waiting for Restore')).toBeDefined()
  })

  it('cancels the run from the row action', () => {
    const onCancel = vi.fn()

    render(<EditStripRunRow run={view({})} fromNumber={4} onCancel={onCancel} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel Upscale 2x' }))

    expect(onCancel).toHaveBeenCalledWith('run-one')
  })
})
