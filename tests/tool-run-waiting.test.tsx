// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ToolActivityPrimary } from '@/features/tools/tool-activity-primary'
import { setToolActivity, useToolActivityStore } from '@/features/tools/tool-activity-store'
import type { ToolRunView } from '@/features/tools/tool-run-status'

function view(overrides: Partial<ToolRunView>): ToolRunView {
  return {
    id: 'run-one',
    recordId: 'record-1',
    itemId: 'output-1',
    kind: 'restore',
    label: 'Restore',
    status: 'waiting',
    progress: null,
    waitingFor: 'Upscale',
    error: null,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    isInterrupted: false,
    isWaiting: true,
    canCancel: true,
    ...overrides,
  }
}

beforeEach(() => {
  useToolActivityStore.setState({ byKey: {} })
})

afterEach(cleanup)

describe('active tool action', () => {
  it('shows the waiting position and keeps Cancel enabled', () => {
    setToolActivity({
      toolKind: 'restore',
      recordId: 'record-1',
      activity: { phase: 'waiting', position: 2, updatedAt: 0 },
    })

    render(<ToolActivityPrimary run={view({})} onCancel={vi.fn()} />)

    expect(screen.getByText('Waiting · 2nd')).toBeDefined()

    const cancel = screen.getByRole('button', { name: 'Cancel' })

    expect(cancel.hasAttribute('disabled')).toBe(false)
  })

  it('shows the download percent on the action button', () => {
    setToolActivity({
      toolKind: 'restore',
      recordId: 'record-1',
      activity: { phase: 'downloading', percent: 34, updatedAt: 0 },
    })

    render(<ToolActivityPrimary run={view({})} onCancel={vi.fn()} />)

    expect(screen.getByText('Downloading 34%')).toBeDefined()
  })

  it('shows the run verb and percent', () => {
    setToolActivity({
      toolKind: 'restore',
      recordId: 'record-1',
      activity: { phase: 'running', percent: 12, updatedAt: 0 },
    })

    render(<ToolActivityPrimary run={view({})} onCancel={vi.fn()} />)

    expect(screen.getByText('Restore 12%')).toBeDefined()
  })

  it('cancels a waiting run', () => {
    const onCancel = vi.fn()

    render(<ToolActivityPrimary run={view({})} onCancel={onCancel} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('disables Cancel in a status the engine cannot abort', () => {
    render(
      <ToolActivityPrimary
        run={view({ status: 'downloading', isWaiting: false, canCancel: false })}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true)
  })
})
