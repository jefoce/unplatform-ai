// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Sparkles } from 'lucide-react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CheckItem } from '@/ui/CheckItem'
import { OptionPopover } from '@/ui/OptionPopover'

import { Observer } from './helpers/history'
import { required } from './helpers/required'

const LABELS = { '1K': '1K', '2K': '2K' }

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('CheckItem', () => {
  it('exposes its checked state and reports the picked value', () => {
    const handleSelect = vi.fn()

    render(<CheckItem label="High" value="high" isChecked onSelect={handleSelect} />)

    const row = screen.getByRole('radio', { name: 'High' })

    expect(row.getAttribute('aria-checked')).toBe('true')
    expect(row.className).toContain('focus-visible:bg-hover')

    fireEvent.click(row)

    expect(handleSelect).toHaveBeenCalledWith('high')
  })

  it('skips a disabled middle option and wraps in both directions', async () => {
    const handleValueChange = vi.fn()

    render(
      <OptionPopover
        label="Mode"
        options={['a', 'b', 'c']}
        labels={{ a: 'A', b: 'B', c: 'C' }}
        value="a"
        onValueChange={handleValueChange}
        optionDisabled={isMiddleOption}
        optionReason={reasonOfMiddleOption}
        closeOnPick={false}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mode: A' }))

    const first = await screen.findByRole('radio', { name: 'A' })
    const middle = screen.getByRole('radio', { name: /B/ })
    const last = screen.getByRole('radio', { name: 'C' })

    expect(middle.getAttribute('aria-disabled')).toBe('true')

    fireEvent.keyDown(first, { key: 'ArrowDown' })

    expect(document.activeElement).toBe(last)
    expect(handleValueChange).toHaveBeenLastCalledWith('c')

    fireEvent.keyDown(last, { key: 'ArrowDown' })

    expect(document.activeElement).toBe(first)
    expect(handleValueChange).toHaveBeenLastCalledWith('a')

    fireEvent.keyDown(first, { key: 'ArrowUp' })

    expect(document.activeElement).toBe(last)
  })

  it('keeps a disabled checked row focusable and describes its reason', async () => {
    render(
      <OptionPopover
        label="Mode"
        options={['a', 'b', 'c']}
        labels={{ a: 'A', b: 'B', c: 'C' }}
        value="b"
        onValueChange={vi.fn()}
        optionDisabled={isMiddleOption}
        optionReason={reasonOfMiddleOption}
        closeOnPick={false}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Mode: B' }))

    const checked = await screen.findByRole<HTMLButtonElement>('radio', { name: /B/ })

    expect(checked.getAttribute('aria-checked')).toBe('true')
    expect(checked.getAttribute('aria-disabled')).toBe('true')
    expect(checked.getAttribute('tabindex')).toBe('0')
    expect(checked.disabled).toBe(false)

    checked.focus()

    expect(document.activeElement).toBe(checked)

    const describedBy = checked.getAttribute('aria-describedby')
    const reason = document.getElementById(describedBy ?? '')

    expect(reason?.textContent).toBe('Result would be too large')
  })
})

function isMiddleOption(option: string): boolean {
  return option === 'b'
}

function reasonOfMiddleOption(option: string): string | null {
  if (option === 'b') {
    return 'Result would be too large'
  }

  return null
}

describe('OptionPopover', () => {
  it('shows the header, marks the current value and picks another', async () => {
    const handleValueChange = vi.fn()

    render(
      <OptionPopover
        label="Resolution"
        options={['1K', '2K']}
        labels={LABELS}
        value="1K"
        onValueChange={handleValueChange}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Resolution: 1K' }))

    expect(screen.getByRole('radiogroup', { name: 'Resolution' })).not.toBeNull()
    expect(await screen.findByText('Resolution')).not.toBeNull()

    expect(screen.getByRole('radio', { name: '1K' }).getAttribute('aria-checked')).toBe('true')

    expect(screen.getByRole('radio', { name: '2K' }).getAttribute('aria-checked')).toBe('false')

    fireEvent.click(screen.getByRole('radio', { name: '2K' }))

    expect(handleValueChange).toHaveBeenCalledWith('2K')

    await waitFor(() => {
      expect(screen.queryByRole('radio')).toBeNull()
    })
  })

  it('moves the radio selection with the arrow keys', async () => {
    const handleValueChange = vi.fn()

    render(
      <OptionPopover
        label="Resolution"
        options={['1K', '2K']}
        labels={LABELS}
        value="1K"
        onValueChange={handleValueChange}
        closeOnPick={false}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Resolution: 1K' }))

    const first = await screen.findByRole('radio', { name: '1K' })
    const second = screen.getByRole('radio', { name: '2K' })

    expect(first.getAttribute('tabindex')).toBe('0')
    expect(second.getAttribute('tabindex')).toBe('-1')

    fireEvent.keyDown(first, { key: 'ArrowDown' })

    expect(handleValueChange).toHaveBeenCalledWith('2K')
    expect(document.activeElement).toBe(second)
  })

  it('hides the menu while disabled', () => {
    render(
      <OptionPopover
        label="Quality"
        options={['high']}
        labels={{ high: 'High' }}
        value="high"
        disabled
        onValueChange={vi.fn()}
      />,
    )

    const trigger = required(screen.getByRole('button', { name: 'Quality: High' }), 'trigger')

    expect((trigger as HTMLButtonElement).disabled).toBe(true)
  })

  it('marks a blocked option with its reason and ignores the pick', async () => {
    const handleValueChange = vi.fn()

    render(
      <OptionPopover
        label="Target"
        options={['2', '4']}
        labels={{ '2': '2x', '4': '4x' }}
        value="2"
        onValueChange={handleValueChange}
        optionDisabled={isBlocked}
        optionReason={reasonOfBlocked}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Target: 2x' }))

    const blocked = await screen.findByRole('radio', { name: /4x/ })

    expect((blocked as HTMLButtonElement).disabled).toBe(true)
    // One visible detail line and one sr-only copy for aria-describedby.
    expect(screen.getAllByText('Result would be too large')).toHaveLength(2)

    fireEvent.click(blocked)

    expect(handleValueChange).not.toHaveBeenCalled()
  })
})

function renderResolution(): HTMLButtonElement {
  render(
    <OptionPopover
      label="Resolution"
      options={['1K', '2K']}
      labels={LABELS}
      value="1K"
      onValueChange={vi.fn()}
    />,
  )

  return screen.getByRole('button', { name: 'Resolution: 1K' })
}

describe('OptionPopover chip trigger', () => {
  it('shows an icon chip with the current value only and keeps the full aria label', () => {
    render(
      <OptionPopover
        label="Quality"
        options={['low', 'high']}
        labels={{ low: 'Low', high: 'High' }}
        value="high"
        onValueChange={vi.fn()}
        icon={<Sparkles size={14} aria-hidden />}
      />,
    )

    const trigger = required(screen.getByRole('button', { name: 'Quality: High' }), 'trigger')
    const icon = required(trigger.querySelector('svg.lucide-sparkles'), 'icon')

    expect(trigger.textContent).toBe('High')
    expect(trigger.querySelector('span')?.className).toContain('size-4')
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.getAttribute('stroke')).toBe('currentColor')
  })
})

describe('OptionPopover close focus', () => {
  it('returns focus to the trigger on Escape', async () => {
    const trigger = renderResolution()

    trigger.focus()
    fireEvent.click(trigger)

    const group = await screen.findByRole('radiogroup', { name: 'Resolution' })

    fireEvent.keyDown(group, { key: 'Escape' })

    await waitFor(() => {
      expect(screen.queryByRole('radiogroup')).toBeNull()
    })

    expect(document.activeElement).toBe(trigger)
  })

  it('leaves focus off the trigger on a pointer close', async () => {
    const trigger = renderResolution()

    fireEvent.click(trigger)

    await screen.findByRole('radiogroup', { name: 'Resolution' })

    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })

    fireEvent.pointerDown(document.body, { button: 0 })
    fireEvent.click(document.body)

    await waitFor(() => {
      expect(screen.queryByRole('radiogroup')).toBeNull()
    })

    expect(document.activeElement).not.toBe(trigger)
  })
})

function isBlocked(option: '2' | '4'): boolean {
  return option === '4'
}

function reasonOfBlocked(option: '2' | '4'): string | null {
  if (option === '4') {
    return 'Result would be too large'
  }

  return null
}
