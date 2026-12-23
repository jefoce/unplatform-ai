// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { KeychainEntryList } from '@/features/settings/KeychainEntryList'

afterEach(() => {
  cleanup()
})

describe('keychain entry list', () => {
  it('shows the real keychain item and never falls back to every key name', () => {
    render(<KeychainEntryList names={[]} />)

    expect(screen.getByText('unplatform-ai › secrets')).toBeTruthy()
    expect(screen.queryByText('unplatform-ai › OPENROUTER_API_KEY')).toBeNull()
  })

  it('adds the key names returned by the probe', () => {
    render(<KeychainEntryList names={['OPENROUTER_API_KEY']} />)

    expect(screen.getByText('unplatform-ai › secrets')).toBeTruthy()
    expect(screen.getByText('unplatform-ai › OPENROUTER_API_KEY')).toBeTruthy()
  })
})
