// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { ModelSite } from '@/core/model-sites'
import type { SecretName } from '@/core/secret-names'
import type { SecretKeyStatus } from '@/core/types'
import { ModelSiteTokens } from '@/features/settings/ModelSiteTokens'

const NO_KEY = { set: false, source: null } as SecretKeyStatus

const KEYS = { HUGGINGFACE_TOKEN: NO_KEY, CIVITAI_TOKEN: NO_KEY } as Record<
  SecretName,
  SecretKeyStatus
>

function show(connected: ModelSite[]): void {
  render(<ModelSiteTokens connected={connected} keys={KEYS} values={{}} onChange={() => {}} />)
}

afterEach(cleanup)

describe('tokens of model sites', () => {
  it('are offered only for a site without a sign-in', () => {
    show(['huggingface'])
    fireEvent.click(screen.getByText('Use a token instead'))

    expect(screen.queryByText('Hugging Face token (optional)')).toBeNull()
    expect(screen.queryByText('Hugging Face tokens')).toBeNull()
    expect(screen.getByText('Civitai API key (optional)')).toBeTruthy()
  })

  it('are gone when both sites are connected', () => {
    show(['huggingface', 'civitai'])

    expect(screen.queryByText('Use a token instead')).toBeNull()
  })
})
