// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { WindowDropOverlay } from '@/features/media-input/WindowDropOverlay'
import { useEditorDragStore } from '@/features/shared/editor-open-store'

afterEach(() => {
  useEditorDragStore.setState({ isEditorOpen: false, isDragging: false })
  cleanup()
})

describe('WindowDropOverlay', () => {
  it('renders while dragging and hides after', () => {
    const view = render(<WindowDropOverlay isDragging hint="as references" />)

    expect(screen.getByText('Drop to add')).toBeDefined()
    expect(screen.getByText('as references')).toBeDefined()

    view.rerender(<WindowDropOverlay isDragging={false} hint="as references" />)

    expect(screen.queryByText('Drop to add')).toBeNull()
  })

  it('stays hidden while an editor is open', () => {
    useEditorDragStore.setState({ isEditorOpen: true, isDragging: true })
    render(<WindowDropOverlay isDragging hint="as references" />)

    expect(screen.queryByText('Drop to add')).toBeNull()
  })
})
