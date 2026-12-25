// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PACK_COMMAND, packInstallResult, type PackInstallStatus } from '@/core/api/pack-install'
import { PackInstallPanel } from '@/features/settings/PackInstallPanel'

const mocks = vi.hoisted(() => {
  return { installPack: vi.fn(), copyText: vi.fn() }
})

vi.mock('@/lib/api/endpoints', () => {
  return { installPack: mocks.installPack }
})

vi.mock('@/lib/notify', () => {
  return { copyText: mocks.copyText }
})

function install(status: PackInstallStatus) {
  const onInstalled = vi.fn()

  mocks.installPack.mockResolvedValue(packInstallResult(status))
  render(<PackInstallPanel baseUrl="http://127.0.0.1:8188" onInstalled={onInstalled} />)
  fireEvent.click(screen.getByRole('button', { name: 'Install pack' }))

  return onInstalled
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('PackInstallPanel', () => {
  it('offers the command to copy when Manager refuses', async () => {
    const onInstalled = install('refused')

    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }))

    expect(mocks.copyText).toHaveBeenCalledWith(PACK_COMMAND, 'Command copied')
    expect(onInstalled).not.toHaveBeenCalled()
  })

  it('tests the endpoint again once the pack runs', async () => {
    const onInstalled = install('ready')

    await screen.findByText('The pack is installed and running.')

    expect(onInstalled).toHaveBeenCalledOnce()
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull()
  })
})
