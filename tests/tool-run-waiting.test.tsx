// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ToolActivityPrimary } from '@/features/tools/tool-activity-primary'
import type { ToolFooterState } from '@/features/tools/tool-footer-state'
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

function stateOf(text: string, run: ToolRunView): ToolFooterState {
  return {
    activity: { phase: 'waiting', updatedAt: 0 },
    text,
    message: null,
    isActive: true,
    isFailed: false,
    run,
  }
}

afterEach(cleanup)

describe('active tool action', () => {
  it('shows the waiting position and keeps Cancel enabled', () => {
    render(
      <ToolActivityPrimary state={stateOf('Waiting \u00b7 2nd', view({}))} onCancel={vi.fn()} />,
    )

    expect(screen.getByText('Waiting \u00b7 2nd')).toBeDefined()

    const cancel = screen.getByRole('button', { name: 'Cancel' })
    const progress = screen.getByText('Waiting \u00b7 2nd')

    expect(cancel.hasAttribute('disabled')).toBe(false)
    expect(cancel.compareDocumentPosition(progress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('cancels a waiting run', () => {
    const onCancel = vi.fn()

    render(
      <ToolActivityPrimary state={stateOf('Waiting \u00b7 2nd', view({}))} onCancel={onCancel} />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('disables Cancel in a status the engine cannot abort', () => {
    render(
      <ToolActivityPrimary
        state={stateOf(
          'Downloading 34%',
          view({ status: 'downloading', isWaiting: false, canCancel: false }),
        )}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true)
  })
})
