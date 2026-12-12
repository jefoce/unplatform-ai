// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AboutSection } from '@/features/updates/AboutSection'
import { WEBSITE_URL } from '@/features/updates/links'

const platformMock = vi.hoisted(() => {
  return {
    openExternal: vi.fn(async () => {}),
    openNotices: vi.fn(),
    openThirdPartyLicenses: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: platformMock }
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('AboutSection links', () => {
  it('shows keyboard focus on every link button', () => {
    render(<AboutSection version="0.5.0" />)

    const links = [
      screen.getByRole('button', { name: 'Short tour' }),
      screen.getByRole('button', { name: 'Licensed under AGPL-3.0' }),
      screen.getByRole('button', { name: 'Source code' }),
      screen.getByRole('button', { name: 'Third-party notices' }),
      screen.getByRole('button', { name: 'Third-party licenses' }),
    ]

    for (const link of links) {
      expect(link.classList.contains('focus-visible:text-fg')).toBe(true)
      expect(link.classList.contains('focus-visible:underline')).toBe(true)
    }
  })

  it('opens the bundled third-party licenses', () => {
    render(<AboutSection version="0.5.0" />)

    fireEvent.click(screen.getByRole('button', { name: 'Third-party licenses' }))

    expect(platformMock.openThirdPartyLicenses).toHaveBeenCalledTimes(1)
  })

  it('opens the short tour on the Unplatform website', () => {
    render(<AboutSection version="0.5.0" />)

    fireEvent.click(screen.getByRole('button', { name: 'Short tour' }))

    expect(platformMock.openExternal).toHaveBeenCalledWith(WEBSITE_URL)
  })
})
