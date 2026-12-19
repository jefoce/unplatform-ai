// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { AudioChip } from '@/features/generator/options/AudioChip'
import { useGeneratorStore } from '@/features/generator/store/store'

beforeEach(() => {
  useGeneratorStore.setState({ presetId: 'wan-3.0', audio: false })
})

afterEach(() => {
  cleanup()
})

describe('AudioChip', () => {
  it('toggles audio when the preset can disable it', () => {
    render(<AudioChip />)

    const chip = screen.getByRole('button', { name: 'Off' })

    expect(chip.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(chip)

    expect(screen.getByRole('button', { name: 'On' }).getAttribute('aria-pressed')).toBe('true')
    expect(useGeneratorStore.getState().audio).toBe(true)
  })

  it('renders a fixed Audio off chip when the preset does not support audio', () => {
    useGeneratorStore.setState({ presetId: 'minimax-h3-max', audio: true })

    render(<AudioChip />)

    const chip = document.querySelector<HTMLElement>('[data-prompt-chip="audio"]')

    expect(chip).not.toBeNull()
    expect(chip?.tagName).toBe('SPAN')
    expect(chip?.textContent?.trim()).toBe('Audio off')
    expect(chip?.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Audio off' })).toBeNull()

    if (chip !== null) {
      fireEvent.click(chip)
    }

    expect(useGeneratorStore.getState().audio).toBe(true)

    expect(document.querySelector('[data-prompt-chip="audio"]')?.textContent?.trim()).toBe(
      'Audio off',
    )
  })

  it('renders a fixed Audio on chip when the preset cannot disable audio', () => {
    useGeneratorStore.setState({ presetId: 'flux-3-1-video', audio: false })

    render(<AudioChip />)

    const chip = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio on' })

    expect(chip.getAttribute('aria-pressed')).toBe('true')
    expect(chip.disabled).toBe(true)

    fireEvent.click(chip)

    expect(useGeneratorStore.getState().audio).toBe(false)
    expect(screen.getByText('Audio on')).toBeTruthy()
  })
})
