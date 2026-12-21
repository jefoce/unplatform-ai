// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SecretField } from '@/features/settings/SecretField'

const mocks = vi.hoisted(() => {
  return { confirmAction: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

beforeEach(() => {
  mocks.confirmAction.mockReset()
  mocks.confirmAction.mockResolvedValue(false)
})

afterEach(() => {
  cleanup()
})

function renderField(
  overrides: { remove?: boolean; source?: 'keychain' | 'env'; value?: string } = {},
) {
  const onChange = vi.fn()

  render(
    <SecretField
      name="OPENROUTER_API_KEY"
      label="API key"
      status={{ set: true, source: overrides.source ?? 'keychain', hint: '1234' }}
      value={overrides.value ?? ''}
      remove={overrides.remove ?? false}
      onChange={onChange}
    />,
  )

  return onChange
}

describe('SecretField remove', () => {
  it('asks before marking a stored key for removal', async () => {
    const onChange = renderField()

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    })

    expect(mocks.confirmAction).toHaveBeenCalledWith({
      title: 'Remove API key?',
      message: 'The saved key will be removed when you save.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('marks removal after confirm and undoes without asking', async () => {
    mocks.confirmAction.mockResolvedValue(true)
    const onChange = renderField()

    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('OPENROUTER_API_KEY', { remove: true })
    })

    cleanup()
    const undoChange = renderField({ remove: true })

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))

    expect(undoChange).toHaveBeenCalledWith('OPENROUTER_API_KEY', { remove: false })
    expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
  })

  it('keeps environment keys read-only', () => {
    renderField({ source: 'env' })

    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  it('does not report focus or reveal as a value change', () => {
    const onChange = renderField({ value: 'draft-key' })
    const input = document.querySelector<HTMLInputElement>('input[name="OPENROUTER_API_KEY"]')

    expect(input).not.toBeNull()

    if (input === null) {
      return
    }

    fireEvent.focus(input)
    fireEvent.click(screen.getByRole('button', { name: 'Show value' }))
    fireEvent.click(screen.getByRole('button', { name: 'Hide value' }))

    expect(onChange).not.toHaveBeenCalled()
  })
})
