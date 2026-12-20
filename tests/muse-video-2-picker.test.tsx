// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ModelVideoRow } from '@/features/generator/model/ModelVideoRow'
import { videoPickerModel } from '@/features/generator/model/video-picker-model'
import { AudioChip } from '@/features/generator/options/AudioChip'
import { useGeneratorStore } from '@/features/generator/store/store'

import { getPreset } from '../src/core/presets'

afterEach(() => {
  cleanup()
})

describe('Muse Video 2 picker row', () => {
  it('shows the Meta brand mark and audio description', () => {
    const preset = getPreset('muse-video-2')
    const model = videoPickerModel(preset, null)

    expect(model.id).toBe('muse-video-2')
    expect(model.title).toBe('Muse Video 2')
    expect(model.description).toContain('720p')
    expect(model.description).toContain('4-30s')
    expect(model.description).toContain('Audio')

    const { container } = render(
      <ModelVideoRow
        model={model}
        preset={preset}
        entry={null}
        selected={false}
        onSelect={vi.fn()}
      />,
    )

    const brand = container.querySelector<HTMLElement>('[data-brand="meta"]')
    const mask = brand?.querySelector<HTMLElement>('span[aria-hidden]')

    expect(brand).not.toBeNull()
    expect(mask?.style.maskImage).toContain('/brand-icons/meta.svg')
  })

  it('renders a fixed on audio chip', () => {
    useGeneratorStore.setState({ presetId: 'muse-video-2', audio: false })
    render(<AudioChip />)

    const chip = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio on' })

    expect(chip.textContent?.trim()).toBe('On')
    expect(chip.disabled).toBe(true)
  })
})
