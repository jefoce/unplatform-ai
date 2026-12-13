// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react'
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
  // The card keeps the full detail: the struck list rate and the percent off.
  it('shows the struck list rate next to the discount chip', () => {
    render(
      <Popover>
        <ModelPickerTrigger
          model={WAN_ROW}
          title={WAN.title}
          discount={0.15}
          listRateText="$0.06/s"
          kind="video"
        />
      </Popover>,
    )

    const card = screen.getByRole('button', { name: /Model/ })

    expect(within(card).getByText('$0.06/s').className).toContain('line-through')
    expect(within(card).getByText('15% off').className).toContain('text-accent')
  })
})
