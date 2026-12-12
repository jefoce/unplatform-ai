// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import { ModelLicenseNotice } from '@/features/models/model-license-notice'
import { ModelRow } from '@/features/models/model-row'

import { required } from './helpers/required'

const MODEL: ModelInstallView = {
  id: 'restore-faces',
  toolRole: 'restore',
  title: 'Faces',
  tier: null,
  floor: 0,
  license: { id: 'mit', url: 'https://example.com/same' },
  licenseNotice: null,
  state: 'installed',
  bytesOnDisk: 1,
  totalBytes: 1,
  error: null,
  errorKind: null,
}

const mocks = vi.hoisted(() => {
  return {
    openExternal: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: { openExternal: mocks.openExternal } }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

beforeEach(() => {
  mocks.openExternal.mockReset()
  mocks.openExternal.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
})

describe('ModelLicenseNotice', () => {
  it('opens one terms button per link', () => {
    render(
      <ModelLicenseNotice
        notice={{
          text: 'Non-commercial terms apply.',
          links: ['https://example.com/first', 'https://example.com/second'],
        }}
      />,
    )

    const buttons = screen.getAllByRole('button', { name: 'Full terms' })

    expect(buttons).toHaveLength(2)
  })

  it('opens each link from its own button', () => {
    render(
      <ModelLicenseNotice
        notice={{
          text: 'Non-commercial terms apply.',
          links: ['https://example.com/first', 'https://example.com/second'],
        }}
      />,
    )

    const buttons = screen.getAllByRole('button', { name: 'Full terms' })

    fireEvent.click(required(buttons[0], 'first terms button'))
    fireEvent.click(required(buttons[1], 'second terms button'))

    expect(mocks.openExternal).toHaveBeenNthCalledWith(1, 'https://example.com/first')
    expect(mocks.openExternal).toHaveBeenNthCalledWith(2, 'https://example.com/second')
  })

  it('opens the same license URL from the notice and a model row', () => {
    render(
      <>
        <ModelLicenseNotice
          notice={{ text: 'Non-commercial terms apply.', links: ['https://example.com/same'] }}
        />
        <ModelRow model={MODEL} onDownload={vi.fn()} onDelete={vi.fn(async () => {})} />
      </>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Full terms' }))
    fireEvent.click(screen.getByRole('button', { name: 'mit' }))

    expect(mocks.openExternal).toHaveBeenNthCalledWith(1, 'https://example.com/same')
    expect(mocks.openExternal).toHaveBeenNthCalledWith(2, 'https://example.com/same')
  })
})
