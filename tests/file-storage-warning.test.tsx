// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  FILE_STORAGE_PATH,
  KEYCHAIN_FILE_COMPARE_FILE_BODY,
  KEYCHAIN_FILE_COMPARE_FILE_TITLE,
  KEYCHAIN_FILE_COMPARE_SYSTEM_BODY,
  KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE,
  KEYCHAIN_FILE_CONFIRM_LINE,
  KEYCHAIN_FILE_CONFIRM_TITLE,
  KEYCHAIN_FILE_PATH_COPIED,
  KEYCHAIN_FILE_PATH_COPY_LABEL,
  KEYCHAIN_KEEP_KEYCHAIN_LABEL,
  KEYCHAIN_USE_FILE_CONFIRM_LABEL,
} from '@/core/keychain-copy'
import { confirmFileStorage } from '@/features/settings/file-storage-confirm'

const mocks = vi.hoisted(() => {
  return { copyText: vi.fn() }
})

vi.mock('@/lib/notify', () => {
  return { copyText: mocks.copyText }
})

beforeEach(() => {
  mocks.copyText.mockReset()
  mocks.copyText.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

async function openWarning() {
  let answer = Promise.resolve(false)

  act(() => {
    answer = confirmFileStorage()
  })

  await screen.findByRole('dialog')

  return { answer }
}

describe('file storage warning', () => {
  it('compares the stores, copies the path and keeps the keychain by default', async () => {
    const { answer } = await openWarning()

    expect(
      screen.getAllByRole('heading', { name: KEYCHAIN_FILE_CONFIRM_TITLE }).length,
    ).toBeGreaterThan(0)

    expect(screen.getByText(KEYCHAIN_FILE_COMPARE_SYSTEM_TITLE)).toBeTruthy()
    expect(screen.getByText(KEYCHAIN_FILE_COMPARE_SYSTEM_BODY)).toBeTruthy()
    expect(screen.getByText(KEYCHAIN_FILE_COMPARE_FILE_TITLE)).toBeTruthy()
    expect(screen.getByText(KEYCHAIN_FILE_COMPARE_FILE_BODY)).toBeTruthy()
    expect(screen.getByText(KEYCHAIN_FILE_CONFIRM_LINE)).toBeTruthy()
    expect(screen.getByText(FILE_STORAGE_PATH)).toBeTruthy()

    const keep = screen.getByRole('button', { name: KEYCHAIN_KEEP_KEYCHAIN_LABEL })
    const useFile = screen.getByRole('button', { name: KEYCHAIN_USE_FILE_CONFIRM_LABEL })

    expect(useFile.className).toContain('text-danger')

    await waitFor(() => {
      expect(document.activeElement).toBe(keep)
    })

    fireEvent.click(screen.getByRole('button', { name: KEYCHAIN_FILE_PATH_COPY_LABEL }))

    expect(mocks.copyText).toHaveBeenCalledWith(FILE_STORAGE_PATH, KEYCHAIN_FILE_PATH_COPIED)

    fireEvent.click(keep)

    await expect(answer).resolves.toBe(false)
  })

  it('uses a file only when the danger action is picked', async () => {
    const { answer } = await openWarning()

    fireEvent.click(screen.getByRole('button', { name: KEYCHAIN_USE_FILE_CONFIRM_LABEL }))

    await expect(answer).resolves.toBe(true)
  })
})
