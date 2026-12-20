// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { AudioChip } from '@/features/generator/options/AudioChip'
import { useGeneratorStore } from '@/features/generator/store/store'

function iconClassOf(chip: HTMLElement): string {
  return chip.querySelector('svg')?.getAttribute('class') ?? ''
}

beforeEach(() => {
  useGeneratorStore.setState({ presetId: 'wan-3.0', audio: false })
})

afterEach(() => {
  cleanup()
})

describe('AudioChip', () => {
  it('toggles short On and Off text while keeping the accessible name', () => {
    render(<AudioChip />)

    const offChip = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio off' })

    expect(offChip.textContent?.trim()).toBe('Off')
    expect(offChip.getAttribute('aria-label')).toBe('Audio off')
    expect(offChip.getAttribute('aria-pressed')).toBe('false')
    expect(iconClassOf(offChip)).toContain('lucide-volume-x')

    fireEvent.click(offChip)

    const onChip = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio on' })

    expect(onChip.textContent?.trim()).toBe('On')
    expect(onChip.getAttribute('aria-label')).toBe('Audio on')
    expect(onChip.getAttribute('aria-pressed')).toBe('true')
    expect(iconClassOf(onChip)).toContain('lucide-volume-2')
    expect(useGeneratorStore.getState().audio).toBe(true)

    fireEvent.click(onChip)

    const toggledOff = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio off' })

    expect(toggledOff.textContent?.trim()).toBe('Off')
    expect(toggledOff.getAttribute('aria-pressed')).toBe('false')
    expect(useGeneratorStore.getState().audio).toBe(false)
  })

  it('renders a non-button Off chip named Audio off when audio is unsupported', () => {
    useGeneratorStore.setState({ presetId: 'minimax-h3-max', audio: true })

    render(<AudioChip />)

    const chip = document.querySelector<HTMLElement>('[data-prompt-chip="audio"]')

    expect(chip).not.toBeNull()

    if (chip === null) {
      throw new Error('audio chip missing')
    }

    expect(chip.tagName).toBe('SPAN')
    expect(chip.textContent?.trim()).toBe('Off')
    expect(chip.getAttribute('aria-label')).toBe('Audio off')
    expect(chip.getAttribute('aria-pressed')).toBe('false')
    expect(iconClassOf(chip)).toContain('lucide-volume-x')
    expect(screen.queryByRole('button', { name: 'Audio off' })).toBeNull()

    fireEvent.click(chip)

    expect(useGeneratorStore.getState().audio).toBe(true)
    expect(document.querySelector('[data-prompt-chip="audio"]')?.textContent?.trim()).toBe('Off')
  })

  it('renders a disabled fixed On chip named Audio on when audio cannot be disabled', () => {
    useGeneratorStore.setState({ presetId: 'flux-3-1-video', audio: false })

    render(<AudioChip />)

    const chip = screen.getByRole<HTMLButtonElement>('button', { name: 'Audio on' })

    expect(chip.textContent?.trim()).toBe('On')
    expect(chip.getAttribute('aria-label')).toBe('Audio on')
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    expect(chip.disabled).toBe(true)
    expect(iconClassOf(chip)).toContain('lucide-volume-2')

    fireEvent.click(chip)

    expect(useGeneratorStore.getState().audio).toBe(false)
    expect(screen.getByRole('button', { name: 'Audio on' }).textContent?.trim()).toBe('On')
  })
})
