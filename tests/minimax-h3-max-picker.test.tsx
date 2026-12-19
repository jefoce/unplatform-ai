// @vitest-environment jsdom

import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'

import { getPreset } from '../src/core/presets'

afterEach(() => {
  cleanup()
})

describe('MiniMax H3 Max picker row', () => {
  it('shows no audio and the MiniMax brand mark', () => {
    const preset = getPreset('minimax-h3-max')
    const model = videoPickerModel(preset, null)

    expect(model.id).toBe('minimax-h3-max')
    expect(model.title).toBe('MiniMax H3 Max')
    expect(model.description).toContain('480-768p')
    expect(model.description).toContain('5-15s')
    expect(model.description).not.toContain('Audio')
    expect(model.priceText).toMatch(/^from ≈ \$0\.05\/s\+$/u)

    const { container } = render(
      <ModelVideoRow
        model={model}
        preset={preset}
        entry={null}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const brand = container.querySelector<HTMLElement>('[data-brand="minimax"]')
    const mask = brand?.querySelector<HTMLElement>('span[aria-hidden]')

    expect(brand).not.toBeNull()
    expect(mask?.style.maskImage).toContain('/brand-icons/minimax.svg')
  })
})
