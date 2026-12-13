// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EditStripRunRow } from '@/features/history/details/EditStripRunRow'
import type { ToolRunView } from '@/features/tools/tool-run-types'

import { toolRunView } from './helpers/tool-run-view'

const MASK_SIZE = { width: 2576, height: 1440 }

function maskRun(overrides: Partial<ToolRunView>): ToolRunView {
  return toolRunView({
    overrides: {
      kind: 'mask',
      label: 'Mask edit',
      role: 'mask_apply',
      estimatedUsd: 0.045,
      size: MASK_SIZE,
      ...overrides,
    },
  })
}

function renderRow(run: ToolRunView): void {
  render(
    <EditStripRunRow
      run={run}
      fromNumber={2}
      isCurrent={false}
      onOpen={vi.fn()}
      onCancel={vi.fn()}
    />,
  )
}

afterEach(cleanup)

describe('running mask row price', () => {
  it('puts the estimate after the size on the second line', () => {
    renderRow(maskRun({}))

    expect(screen.getByText('Mask edit')).toBeDefined()
    expect(screen.getByText('from V2')).toBeDefined()
    expect(document.querySelector('[data-run-meta]')?.textContent).toBe('2576×1440 · ≈ $0.045')
    expect(document.querySelector('[data-run-price]')?.textContent).toBe('≈ $0.045')
  })

  it('keeps the detail line when the mask run failed', () => {
    renderRow(maskRun({ status: 'failed', isFailed: true, error: new Error('nope') }))

    expect(screen.queryByText('2576×1440')).toBeNull()
    expect(screen.getByText('nope')).toBeDefined()
  })
})
