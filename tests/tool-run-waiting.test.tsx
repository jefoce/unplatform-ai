// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ToolRunProgress } from '@/features/tools/tool-run-progress'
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
    isWaiting: true,
    canCancel: true,
    ...overrides,
  }
}

afterEach(cleanup)

describe('waiting tool run', () => {
  it('names the running tool and keeps Cancel enabled', () => {
    render(<ToolRunProgress run={view({})} onCancel={vi.fn()} />)

    expect(screen.getByText('Waiting for Upscale')).toBeDefined()

    const cancel = screen.getByRole('button', { name: 'Cancel' })

    expect(cancel.hasAttribute('disabled')).toBe(false)
  })

  it('cancels a waiting run', () => {
    const onCancel = vi.fn()

    render(<ToolRunProgress run={view({})} onCancel={onCancel} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))

    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('disables Cancel in a status the engine cannot abort', () => {
    render(
      <ToolRunProgress
        run={view({ status: 'downloading', isWaiting: false, canCancel: false })}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cancel' }).hasAttribute('disabled')).toBe(true)
  })
})
