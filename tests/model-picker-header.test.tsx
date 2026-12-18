// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ModelPickerTrigger } from '@/features/generator/model/ModelPickerTrigger'
import type { PickerRow } from '@/features/generator/model/picker-groups'
import { contentWidth } from '@/features/generator/model/picker-view'
import { Popover } from '@/ui/Popover'

import { getPreset } from '../src/core/presets'

const WAN = getPreset('wan-3.0')

const WAN_ROW: PickerRow = {
  id: WAN.id,
  title: WAN.title,
  icon: WAN.icon,
  description: '',
  priceText: '',
  resolutionText: null,
  durationText: null,
  hasAudio: true,
  mediaKind: 'video',
}

afterEach(cleanup)

describe('contentWidth', () => {
  // The viewport clamp replaces the old max-width caps that cut long titles.
  it('keeps the floor and leaves the cap to the viewport', () => {
    expect(contentWidth(true)).toContain('min-w-96')
    expect(contentWidth(true)).not.toContain('max-w-md')
    expect(contentWidth(false)).toContain('min-w-80')
    expect(contentWidth(false)).not.toContain('max-w-sm')
  })
})

describe('ModelPicker panel card', () => {
  // The struck list rate lives on Generate only. The card keeps the percent off.
  it('keeps the discount chip without a struck list rate', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          quote={{ usd: 0.85, listUsd: 1 }}
          kind="video"
        />
      </Popover>,
    )

    const card = screen.getByRole('button', { name: /Model/ })

    expect(within(card).getByText('15% off').className).toContain('text-accent')
    expect(card.querySelector('.line-through')).toBeNull()
  })

  it('shows the discount chip in the image bar without a struck list rate', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          quote={{ usd: 0.85, listUsd: 1 }}
          kind="image"
          variant="bar"
        />
      </Popover>,
    )

    const label = screen.getByText('15% off')
    const chip = label.closest('button')

    expect(label.className).toContain('text-accent')
    expect(chip?.querySelector('.line-through')).toBeNull()
  })

  it('hides the chip when the quote has no discount', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          quote={{ usd: 1, listUsd: 1 }}
          kind="video"
        />
      </Popover>,
    )

    expect(screen.queryByText(/% off/)).toBeNull()
  })

  it('shows the learned price note in the model card tooltip', async () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          quote={{ usd: 1, listUsd: 1 }}
          kind="video"
          priceHint="Based on your last run"
        />
      </Popover>,
    )

    fireEvent.focus(screen.getByRole('button', { name: /Model/ }))

    expect((await screen.findByRole('tooltip')).textContent).toBe('Based on your last run')
  })
})
