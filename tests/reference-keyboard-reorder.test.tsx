// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react'
import { noop } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SortableReference } from '@/features/generator/references/SortableReference'
import {
  type ReferenceReorder,
  ReferenceReorderContext,
} from '@/features/shared/references/reference-reorder'

import { upload } from './helpers/validation-fixtures'

const image = upload('image-2', 'image')

function reorderWith(moveBy: ReferenceReorder['moveBy']): ReferenceReorder {
  return {
    order: [image.id],
    activeId: null,
    start: noop,
    hover: noop,
    drop: noop,
    cancel: noop,
    moveBy,
  }
}

function tileOf(container: HTMLElement): HTMLElement {
  const tile = container.querySelector<HTMLElement>('[data-reference-id]')

  if (tile === null) {
    throw new Error('Reference tile not rendered')
  }

  return tile
}

afterEach(() => {
  cleanup()
})

describe('reference keyboard reorder', () => {
  it('moves the focused tile with Alt and an arrow and announces the position', () => {
    const moveBy = vi.fn(() => {
      return 0
    })

    const { container } = render(
      <ReferenceReorderContext.Provider value={reorderWith(moveBy)}>
        <SortableReference id={image.id} upload={image} label="Image 2" onRemove={noop} />
      </ReferenceReorderContext.Provider>,
    )

    const tile = tileOf(container)

    expect(tile.tabIndex).toBe(0)

    fireEvent.keyDown(tile, { key: 'ArrowRight', altKey: true })

    expect(moveBy).toHaveBeenCalledWith(image.id, 1)
    expect(container.querySelector('[aria-live]')?.textContent).toBe('Image 2 moved to position 1')
  })

  it('ignores an arrow without Alt', () => {
    const moveBy = vi.fn(() => {
      return 0
    })

    const { container } = render(
      <ReferenceReorderContext.Provider value={reorderWith(moveBy)}>
        <SortableReference id={image.id} upload={image} label="Image 2" onRemove={noop} />
      </ReferenceReorderContext.Provider>,
    )

    fireEvent.keyDown(tileOf(container), { key: 'ArrowLeft' })

    expect(moveBy).not.toHaveBeenCalled()
  })
})
