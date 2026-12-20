// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { MASK_BLENDING_DEFAULT } from '@/core/mask/blending'
import { maskCompositeDetailLine, type MaskCompositeReport } from '@/core/mask/composite-report'
import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import { DetailsPanel } from '@/features/history/details/DetailsPanel'
import { MaskCompositeDetail } from '@/features/history/details/MaskCompositeDetail'
import { maskModeFromDoc } from '@/features/image-generator/mask-doc'
import { MaskBlendingSetting } from '@/features/image-generator/options/MaskBlendingSetting'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { imageItem } from './helpers/image-details-fixture'

const DOC: MaskDoc = {
  schemaVersion: 2,
  primaryImageId: 'upload-one',
  primaryVersionId: null,
  areas: [],
}

const NATURAL: MaskCompositeReport = {
  blending: 'natural',
  edge: 'matting',
  edgeModel: 'birefnet-lite',
  blend: 'poisson',
  color: 'matched',
  seam: 'repaired',
}

const SIMPLE: MaskCompositeReport = {
  blending: 'simple',
  edge: 'feather',
  blend: 'feather',
  color: 'none',
  seam: 'skipped',
  seamReason: 'simple mode',
}

beforeEach(() => {
  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    maskPrimaryImageId: null,
    maskDoc: null,
    maskMode: undefined,
  })
})

afterEach(() => {
  cleanup()
})

describe('mask composite details', () => {
  it('renders the natural tokens in the result details', () => {
    const { container } = render(<MaskCompositeDetail report={NATURAL} />)

    const line = container.querySelector('[data-mask-composite-detail]')

    expect(line?.textContent).toBe(maskCompositeDetailLine(NATURAL))

    expect(line?.textContent).toBe(
      'Edge: matting · Blend: poisson · Color: matched · Seam: repaired',
    )
  })

  it('renders fallback reasons and the simple tokens', () => {
    const fallback: MaskCompositeReport = {
      blending: 'natural',
      edge: 'feather',
      edgeFallback: 'no matting model installed',
      blend: 'poisson',
      color: 'matched',
      seam: 'skipped',
      seamReason: 'no clean-up model installed',
    }

    const { container, rerender } = render(<MaskCompositeDetail report={fallback} />)

    expect(container.textContent).toBe(
      'Edge: feather (Matting unavailable: no matting model installed) · Blend: poisson · Color: matched · Seam: skipped (no clean-up model installed)',
    )

    rerender(<MaskCompositeDetail report={SIMPLE} />)

    expect(container.textContent).toBe(
      'Edge: feather · Blend: feather · Color: not matched · Seam: skipped (simple mode)',
    )
  })

  it('shows the line in details for a mask record and nothing for a legacy record', () => {
    const { container, rerender } = render(
      <DetailsPanel item={imageItem({ maskComposite: NATURAL })} />,
    )

    expect(container.querySelector('[data-mask-composite-detail]')?.textContent).toContain(
      'Edge: matting',
    )

    rerender(<DetailsPanel item={imageItem({})} />)

    expect(container.querySelector('[data-mask-composite-detail]')).toBeNull()
  })
})

describe('mask blending draft', () => {
  it('defaults a legacy document and carries simple into the mask mode', () => {
    const legacyMode = maskModeFromDoc({
      preset: SEEDREAM_5_FLASH,
      doc: DOC,
      feather: undefined,
    })

    expect(legacyMode.blending).toBe(MASK_BLENDING_DEFAULT)

    const simpleMode = maskModeFromDoc({
      preset: SEEDREAM_5_FLASH,
      doc: { ...DOC, blending: 'simple' },
      feather: undefined,
    })

    expect(simpleMode.blending).toBe('simple')
  })

  it('switches the setting and stores simple in the draft', async () => {
    useImageGeneratorStore.setState({
      maskPrimaryImageId: 'upload-one',
      maskDoc: DOC,
      maskMode: maskModeFromDoc({
        preset: SEEDREAM_5_FLASH,
        doc: DOC,
        feather: undefined,
      }),
    })

    render(<MaskBlendingSetting />)

    const trigger = screen.getByRole('button', { name: 'Blending: Natural' })

    expect(trigger.textContent).toBe('Natural')
    expect(trigger.querySelector('svg.lucide-blend')).not.toBeNull()
    expect(trigger.className).toContain('h-8')
    expect(trigger.parentElement?.className).not.toContain('w-36')

    fireEvent.focus(trigger)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Blending: Natural (smooth edges)',
    )

    fireEvent.click(trigger)
    fireEvent.click(screen.getByText('Simple'))

    expect(useImageGeneratorStore.getState().maskDoc?.blending).toBe('simple')
    expect(useImageGeneratorStore.getState().maskMode?.blending).toBe('simple')

    const simple = screen.getByRole('button', { name: 'Blending: Simple' })

    expect(simple.textContent).toBe('Simple')
    expect(simple.querySelector('svg.lucide-blend')).not.toBeNull()

    fireEvent.focus(simple)

    expect((await screen.findByRole('tooltip')).textContent).toBe(
      'Blending: Simple (plain feather)',
    )
  })

  it('hides the setting without a mask draft', () => {
    const { container } = render(<MaskBlendingSetting />)

    expect(container.querySelector('[data-mask-blending]')).toBeNull()
  })
})
