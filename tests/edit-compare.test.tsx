// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { EditStack, EditVersion } from '../src/core/schemas/edit-stack'
import { isTypingTarget } from '../src/features/history/compare/compare-keys'
import { compareSelection } from '../src/features/history/compare/compare-selection'
import { CompareOverlay } from '../src/features/history/compare/CompareOverlay'
import { useHoldCompare } from '../src/features/history/compare/use-hold-compare'

const ROOT_ID = '11111111-1111-4111-8111-111111111111'
const SECOND_ID = '22222222-2222-4222-8222-222222222222'
const THIRD_ID = '33333333-3333-4333-8333-333333333333'

function version(params: { id: string; parentId: string | null; label: string }): EditVersion {
  const { id, parentId, label } = params

  return {
    id,
    parentId,
    toolId: 'upscale',
    file: `edits/record-1/${id}.png`,
    width: 64,
    height: 64,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

const STACK: EditStack = {
  recordId: 'record-1',
  coverId: THIRD_ID,
  versions: [
    version({ id: ROOT_ID, parentId: null, label: 'Original' }),
    version({ id: SECOND_ID, parentId: ROOT_ID, label: 'Upscale 4x' }),
    version({ id: THIRD_ID, parentId: SECOND_ID, label: 'Remove background' }),
  ],
}

function CompareHarness() {
  const mode = useHoldCompare(true)

  return <span data-testid="compare-mode">{mode ?? 'none'}</span>
}

describe('edit compare', () => {
  afterEach(() => {
    cleanup()
  })

  it('ignores keys typed into an input or textarea', () => {
    const input = document.createElement('input')
    const textarea = document.createElement('textarea')
    const button = document.createElement('button')

    expect(isTypingTarget(input)).toBe(true)
    expect(isTypingTarget(textarea)).toBe(true)
    expect(isTypingTarget(button)).toBe(false)
  })

  it('picks the parent or the original version', () => {
    expect(compareSelection(STACK, 'parent')?.compare.id).toBe(SECOND_ID)
    expect(compareSelection(STACK, 'root')?.compare.id).toBe(ROOT_ID)
  })

  it('holds the mode while backslash stays down', () => {
    render(<CompareHarness />)

    fireEvent.keyDown(window, { code: 'Backslash' })
    expect(screen.getByTestId('compare-mode').textContent).toBe('parent')

    fireEvent.keyUp(window, { code: 'Backslash' })
    expect(screen.getByTestId('compare-mode').textContent).toBe('none')

    fireEvent.keyDown(window, { code: 'Backslash', shiftKey: true })
    expect(screen.getByTestId('compare-mode').textContent).toBe('root')
  })

  it('does not react while typing', () => {
    render(
      <>
        <CompareHarness />
        <input aria-label="prompt" />
      </>,
    )

    fireEvent.keyDown(screen.getByLabelText('prompt'), { code: 'Backslash' })

    expect(screen.getByTestId('compare-mode').textContent).toBe('none')
  })

  it('renders two labelled panes', () => {
    const selection = compareSelection(STACK, 'root')

    if (selection === null) {
      throw new Error('compare selection missing')
    }

    render(<CompareOverlay recordId="record-1" mode="root" selection={selection} />)

    expect(screen.getByText('V3 · Remove background')).toBeDefined()
    expect(screen.getByText('V1 · Original')).toBeDefined()
    expect(document.querySelectorAll('[data-compare-pane]').length).toBe(2)
  })

  it('backs each pane with its own blurred version thumb', () => {
    const selection = compareSelection(STACK, 'root')

    if (selection === null) {
      throw new Error('compare selection missing')
    }

    render(<CompareOverlay recordId="record-1" mode="root" selection={selection} />)

    const sources = [...document.querySelectorAll('[data-compare-pane]')].map((pane) => {
      return pane.querySelector('img[src*="blur=1"]')?.getAttribute('src') ?? ''
    })

    expect(sources).toHaveLength(2)
    expect(sources[0]).toContain(THIRD_ID)
    expect(sources[1]).toContain(ROOT_ID)
  })
})
