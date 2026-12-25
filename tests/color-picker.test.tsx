// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { hexOf, hexOfHsv, hsvOf } from '@/core/media/hsv'
import { HexInput } from '@/ui/color/HexInput'

describe('colors', () => {
  it('come back unchanged from hue, saturation and value', () => {
    for (const hex of [
      '#000000',
      '#ffffff',
      '#ff5a5f',
      '#2a9d8f',
      '#4361ee',
      '#00ff00',
      '#7f7f7f',
    ]) {
      expect(hexOfHsv(hsvOf(hex))).toBe(hex)
    }

    expect(hsvOf('#0000ff')).toEqual({ hue: 240, saturation: 1, value: 1 })
  })

  it('are read the way people write them', () => {
    expect(hexOf('FFF')).toBe('#ffffff')
    expect(hexOf(' #2A9d8F ')).toBe('#2a9d8f')
    expect(hexOf('#12345')).toBeNull()
    expect(hexOf('red')).toBeNull()
  })
})

describe('the hex field', () => {
  it('waits for a whole color, and takes a short one when it is left', () => {
    const onChange = vi.fn()

    render(<HexInput value="#000000" onChange={onChange} />)

    const field = screen.getByLabelText('Hex color')

    fireEvent.change(field, { target: { value: 'ff5a5' } })
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.change(field, { target: { value: 'ff5a5f' } })
    expect(onChange).toHaveBeenLastCalledWith('#ff5a5f')

    fireEvent.change(field, { target: { value: '#abc' } })
    fireEvent.blur(field)
    expect(onChange).toHaveBeenLastCalledWith('#aabbcc')
  })
})
