// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CUSTOM_ERROR_RULES } from '@/core/presets/custom/errors'
import { friendlyError } from '@/core/provider-errors'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import { EditStripRunRow } from '@/features/history/details/EditStripRunRow'
import { toolPlaceholderStatusView } from '@/features/history/status/status-view'
import { ErrorIndicator } from '@/features/shared/ErrorIndicator'

import { toolRunView } from './helpers/tool-run-view'

const RAW = 'upai:job_failed: 12: Value not in list'
const TITLE = 'ComfyUI rejected the workflow: SeedVR2VideoUpscaler (node 12) got invalid settings.'
const HINT = 'Update the workflow in ComfyUI.'

afterEach(cleanup)

describe('readable comfy workflow error', () => {
  it('translates a value-not-in-list failure and keeps the raw text', () => {
    const friendly = friendlyError({ raw: RAW, rules: CUSTOM_ERROR_RULES, httpRules: null })

    expect(friendly.title).toBe(TITLE)
    expect(friendly.hint).toBe(HINT)
    expect(friendly.raw).toBe(RAW)
  })

  it('ignores errors that are not from a custom endpoint', () => {
    expect(toolFriendlyError('The tool run failed')).toBeNull()
  })

  it('shows the readable failure in the status view with the raw error', () => {
    const run = toolRunView({
      status: 'failed',
      overrides: {
        isFailed: true,
        isDone: true,
        error: new Error(RAW),
        engine: 'custom',
        provider: 'custom',
      },
    })

    const view = toolPlaceholderStatusView({ run, label: 'Upscale', onRetry: vi.fn() })

    expect(view.error?.title).toBe(TITLE)
    expect(view.line).toBe(HINT)
    expect(view.error?.raw).toBe(RAW)
  })

  it('shows the readable failure in the version row and raw text under Details', () => {
    const run = toolRunView({
      status: 'failed',
      overrides: {
        isFailed: true,
        isDone: true,
        error: new Error(RAW),
        engine: 'custom',
        provider: 'custom',
        binding: {
          provider: 'custom',
          endpointId: 'ep-one',
          modelId: 'core-upscale-image-3b',
          pricing: { mode: 'model', usd: 0 },
        },
      },
    })

    render(
      <EditStripRunRow
        run={run}
        fromNumber={2}
        isCurrent={false}
        onOpen={vi.fn()}
        onCancel={vi.fn()}
      />,
    )

    expect(screen.getByText(`${TITLE} ${HINT}`)).toBeDefined()
    expect(screen.queryByText(RAW)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Details' }))

    const raw = screen.getByText(RAW)

    expect(raw).toBeDefined()
    expect(raw.closest('[data-align]')?.getAttribute('data-align')).toBe('end')
    expect(screen.getByRole('button', { name: /Copy/ })).toBeDefined()
  })

  it('shows the readable failure in the central indicator with raw text under Details', () => {
    render(<ErrorIndicator messages={[RAW]} />)

    const chip = screen.getByRole('button', { name: '1 errors' })

    expect(chip.textContent).toBe('1')
    expect(screen.queryByText(RAW)).toBeNull()

    fireEvent.click(chip)

    expect(screen.getByText(`${TITLE} ${HINT}`)).toBeDefined()
    expect(screen.queryByText(RAW)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Details' }))

    const raw = screen.getByText(RAW)

    expect(raw).toBeDefined()
    expect(raw.closest('[data-align]')?.getAttribute('data-align')).toBe('end')
    expect(screen.getByRole('button', { name: /Copy/ })).toBeDefined()
  })
})
