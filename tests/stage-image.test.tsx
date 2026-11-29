// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StageImage, stageThumbUrl } from '../src/features/preview/StageImage'

const ORIGINAL = '/api/media/uploads/photo'
const STAGE = stageThumbUrl('uploads/photo')

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
})

function mainImage(container: HTMLElement): HTMLImageElement {
  const image = container.querySelector<HTMLImageElement>('img:not([aria-hidden="true"])')

  if (!image) {
    throw new Error('image not rendered')
  }

  return image
}

describe('StageImage', () => {
  it('requests the stage thumb at the stage width', () => {
    expect(STAGE).toContain('w=1280')
  })

  it('shows the stage thumb at fit and the original above 100% zoom', async () => {
    const { container } = render(
      <div data-zoom-content="" data-zoom-scale="1">
        <StageImage src={ORIGINAL} stageSrc={STAGE} alt="photo" fit="contain" />
      </div>,
    )

    expect(mainImage(container).getAttribute('src')).toBe(STAGE)

    const zoom = container.querySelector<HTMLElement>('[data-zoom-content]')

    if (!zoom) {
      throw new Error('zoom layer missing')
    }

    await act(async () => {
      zoom.dataset.zoomScale = '2'
    })

    await waitFor(() => {
      expect(mainImage(container).getAttribute('src')).toBe(ORIGINAL)
    })
  })
})
