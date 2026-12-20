// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { getPreset, setRuntimeVideoPresets } from '@/core/presets'
import { IMAGE_PRESETS, setRuntimeImagePresets } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import { SeedChip } from '@/features/generator/options/SeedChip'
import { useGeneratorStore } from '@/features/generator/store/store'
import { ImageSeedChip } from '@/features/image-generator/options/ImageSeedChip'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { imagePreset } from './helpers/image-presets'

const VIDEO_BASE = getPreset('wan-3.0')
const IMAGE_BASE = imagePreset('seedream-5-0-pro')

function customVideoPreset(isSeeded: boolean): VideoPreset {
  return {
    ...VIDEO_BASE,
    id: `custom.ep1.video-${String(isSeeded)}`,
    family: 'custom',
    seed: isSeeded,
  }
}

function customImagePreset(isSeeded: boolean): ImagePreset {
  return {
    ...IMAGE_BASE,
    id: `custom.ep1.image-${String(isSeeded)}`,
    family: 'custom',
    seed: isSeeded,
  }
}

afterEach(() => {
  cleanup()
  setRuntimeImagePresets([])
  setRuntimeVideoPresets([])
})

describe('seed control visibility', () => {
  it('shows an enabled seed chip for a custom video model with seed support', () => {
    const preset = customVideoPreset(true)

    setRuntimeVideoPresets([preset])
    useGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<SeedChip />)
    const chip = container.querySelector<HTMLButtonElement>('[data-prompt-chip="seed"]')

    expect(chip).not.toBeNull()
    expect(chip?.disabled).toBe(false)
  })

  it('shows a disabled custom video seed chip with the workflow tooltip', async () => {
    const preset = customVideoPreset(false)

    setRuntimeVideoPresets([preset])
    useGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<SeedChip />)
    const chip = container.querySelector<HTMLButtonElement>('[data-prompt-chip="seed"]')

    expect(chip).not.toBeNull()
    expect(chip?.disabled).toBe(true)

    fireEvent.focus(chip?.parentElement as HTMLElement)

    expect(await screen.findByText('This workflow has no seed input')).not.toBeNull()
  })

  it('shows an enabled seed chip for a custom image model with seed support', () => {
    const preset = customImagePreset(true)

    setRuntimeImagePresets([preset])
    useImageGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<ImageSeedChip />)
    const chip = container.querySelector<HTMLButtonElement>('[data-prompt-chip="seed"]')

    expect(chip).not.toBeNull()
    expect(chip?.disabled).toBe(false)
  })

  it('shows a disabled custom image seed chip with the workflow tooltip', async () => {
    const preset = customImagePreset(false)

    setRuntimeImagePresets([preset])
    useImageGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<ImageSeedChip />)
    const chip = container.querySelector<HTMLButtonElement>('[data-prompt-chip="seed"]')

    expect(chip).not.toBeNull()
    expect(chip?.disabled).toBe(true)

    fireEvent.focus(chip?.parentElement as HTMLElement)

    expect(await screen.findByText('This workflow has no seed input')).not.toBeNull()
  })

  it('hides the seed chip for an OpenRouter model without seed', () => {
    const preset = IMAGE_PRESETS.find((item) => {
      return !item.seed
    })

    if (preset === undefined) {
      throw new Error('Missing image preset without seed')
    }

    useImageGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<ImageSeedChip />)

    expect(container.querySelector('[data-prompt-chip="seed"]')).toBeNull()
  })

  it('shows the seed chip for an OpenRouter model with seed', () => {
    const preset = IMAGE_BASE

    useImageGeneratorStore.setState({ presetId: preset.id, seed: null })

    const { container } = render(<ImageSeedChip />)
    const chip = container.querySelector<HTMLButtonElement>('[data-prompt-chip="seed"]')

    expect(chip).not.toBeNull()
    expect(chip?.disabled).toBe(false)
  })
})
