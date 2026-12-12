// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { handleToolPanelKey } from '@/features/tools/tool-panel-keys'

interface HarnessProps {
  onClose?: () => void
  onPrimary?: () => void
}

function Harness(props: HarnessProps) {
  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    handleToolPanelKey({
      event,
      onClose: props.onClose ?? vi.fn(),
      onPrimary: props.onPrimary ?? vi.fn(),
    })
  }

  return (
    <div data-testid="panel" onKeyDown={handleKeyDown}>
      <button type="button">Cancel</button>
      <div role="radio" aria-checked="false" tabIndex={0}>
        Row
      </div>
      <div data-testid="body">Body</div>
    </div>
  )
}

afterEach(cleanup)

describe('handleToolPanelKey', () => {
  it('does not run the primary when Enter lands on a control', () => {
    const onPrimary = vi.fn()

    render(<Harness onPrimary={onPrimary} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Enter' })

    expect(onPrimary).not.toHaveBeenCalled()
  })

  it('does not run the primary when Enter lands on a radio', () => {
    const onPrimary = vi.fn()

    render(<Harness onPrimary={onPrimary} />)
    fireEvent.keyDown(screen.getByRole('radio'), { key: 'Enter' })

    expect(onPrimary).not.toHaveBeenCalled()
  })

  it('runs the primary when Enter lands outside a control', () => {
    const onPrimary = vi.fn()

    render(<Harness onPrimary={onPrimary} />)
    fireEvent.keyDown(screen.getByTestId('body'), { key: 'Enter' })

    expect(onPrimary).toHaveBeenCalledOnce()
  })

  it('closes on Escape', () => {
    const onClose = vi.fn()

    render(<Harness onClose={onClose} />)
    fireEvent.keyDown(screen.getByTestId('body'), { key: 'Escape' })

    expect(onClose).toHaveBeenCalledOnce()
  })

  it('never runs the primary on Escape', () => {
    const onPrimary = vi.fn()

    render(<Harness onPrimary={onPrimary} />)
    fireEvent.keyDown(screen.getByTestId('body'), { key: 'Escape' })

    expect(onPrimary).not.toHaveBeenCalled()
  })
})
