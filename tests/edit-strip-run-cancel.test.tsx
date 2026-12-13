// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ProviderKindId } from '@/core/providers/types'
import { EditStripRunRow } from '@/features/history/details/EditStripRunRow'
import type { ToolRunView } from '@/features/tools/tool-run-types'

function maskView(
  graceNotBefore: string,
  provider: ProviderKindId | null = 'openrouter',
): ToolRunView {
  return {
    id: 'mask-run-one',
    recordId: 'record-1',
    itemId: 'mask-run-one',
    kind: 'mask',
    label: 'Mask edit',
    status: 'running',
    progress: null,
    etaSeconds: null,
    waitingFor: null,
    error: null,
    outcome: null,
    role: 'mask_apply',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-1', outputId: 'output-1' },
    inputs: { maskIds: ['mask-run-one'], invert: false, grow: 0, feather: 0 },
    binding: null,
    provider,
    size: null,
    estimatedUsd: null,
    isDone: false,
    isFailed: false,
    isCancelled: false,
    isInterrupted: false,
    isWaiting: false,
    canCancel: true,
    graceNotBefore,
  }
}

afterEach(cleanup)

describe('mask run version row cancel', () => {
  it('keeps the cancel action while grace remains', () => {
    render(
      <EditStripRunRow
        run={maskView(new Date(Date.now() + 5000).toISOString())}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cancel Mask edit' })).toBeDefined()
  })

  it('drops the cancel action once the request was sent', () => {
    render(
      <EditStripRunRow
        run={maskView(new Date(Date.now() - 1000).toISOString())}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: 'Cancel Mask edit' })).toBeNull()
  })

  it('keeps the cancel action for a custom endpoint after grace', () => {
    render(
      <EditStripRunRow
        run={maskView(new Date(Date.now() - 1000).toISOString(), 'custom')}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: 'Cancel Mask edit' })).toBeDefined()
  })

  it('treats an unknown provider as paid after grace', () => {
    render(
      <EditStripRunRow
        run={maskView(new Date(Date.now() - 1000).toISOString(), null)}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: 'Cancel Mask edit' })).toBeNull()
  })
})
