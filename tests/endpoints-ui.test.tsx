// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EndpointTestResult as EndpointTestData } from '@/core/api/endpoints'
import type { EndpointRowDraft } from '@/features/settings/endpoint-draft'
import { EndpointRow } from '@/features/settings/EndpointRow'
import { EndpointTestResult } from '@/features/settings/EndpointTestResult'

const LAST_HEALTH = {
  protocol: 1,
  serverVersion: '0.39.2',
  maxRunning: 1,
  lanAllowed: true,
  authRequired: false,
  maxUploadBytes: 0,
  resultDelete: false,
  checkedAt: '2026-12-14T19:07:00.000Z',
}

const EMPTY_MODELS_MESSAGE =
  'Connected, but ComfyUI serves no models. Check the UPAI workflows in ComfyUI.'

const INSTANCE_RESET_MESSAGE =
  'This ComfyUI was reinstalled or reset. Models will return after its workflows are exported again.'

const FEATURE_WARNING = 'running ComfyUI 0.39.2, supported 0.43.0 or newer'

afterEach(() => {
  cleanup()
})

function row(overrides: Partial<EndpointRowDraft> = {}): EndpointRowDraft {
  return {
    key: 'row-1',
    id: '11111111-1111-4111-8111-111111111111',
    label: 'Studio',
    badge: 'CU1',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
    videoCount: 0,
    imageCount: 0,
    servesNoModels: false,
    featureWarnings: [],
    skippedModels: [],
    isInstanceReset: false,
    runningJobs: 0,
    status: 'unknown',
    tokenValue: '',
    isTokenRemoved: false,
    hasToken: false,
    tokenHint: null,
    isExpanded: true,
    isRemoved: false,
    isTesting: false,
    test: null,
    ...overrides,
  }
}

function renderRow(target: EndpointRowDraft, rows: EndpointRowDraft[] = [target]) {
  render(<EndpointRow row={target} rows={rows} onChange={vi.fn()} onTest={vi.fn()} />)
}

describe('endpoint row warnings', () => {
  it('shows the same ComfyUI instance as the other badge', () => {
    const first = row({ instanceId: 'same', isExpanded: true })
    const second = row({ key: 'row-2', id: null, badge: 'CU2', instanceId: 'same' })

    renderRow(first, [first, second])

    expect(screen.getByText('Same ComfyUI as CU2')).toBeTruthy()
  })

  it('checks the badge live', () => {
    const first = row({ isExpanded: true })
    const second = row({ key: 'row-2', id: null, badge: 'CU1' })

    renderRow(first, [first, second])

    expect(screen.getByText('Badge CU1 is already used')).toBeTruthy()
  })

  it('shows the empty models hint instead of zero counts', () => {
    const target = row({
      lastHealth: LAST_HEALTH,
      status: 'ok',
      videoCount: 0,
      imageCount: 0,
      servesNoModels: true,
    })

    renderRow(target)

    expect(screen.getByText(new RegExp(EMPTY_MODELS_MESSAGE))).toBeTruthy()
    expect(screen.queryByText(/0 video, 0 image models/)).toBeNull()
  })

  it('shows the health feature warnings and the instance reset under the endpoint', () => {
    const target = row({
      lastHealth: LAST_HEALTH,
      status: 'ok',
      featureWarnings: [FEATURE_WARNING],
      isInstanceReset: true,
    })

    renderRow(target)

    expect(screen.getByText(FEATURE_WARNING)).toBeTruthy()
    expect(screen.getByText(INSTANCE_RESET_MESSAGE)).toBeTruthy()
  })

  it('shows skipped models under the endpoint with the reason on hover', () => {
    const target = row({
      lastHealth: LAST_HEALTH,
      status: 'ok',
      skippedModels: [{ id: 'bad-model', reason: 'kind: Invalid option' }],
    })

    renderRow(target)

    const line = screen.getByText('1 model skipped')

    expect(line.getAttribute('title')).toContain('bad-model: kind: Invalid option')
  })
})

describe('endpoint test result', () => {
  it('shows the empty models hint and health warnings for a connected empty endpoint', () => {
    const test: EndpointTestData = {
      ok: true,
      error: null,
      serverVersion: '0.39.2',
      videoCount: 0,
      imageCount: 0,
      authRequired: false,
      lanAllowed: true,
      instanceId: '68a2f891-89db-4162-8292-b50bbe9863d1',
      lastHealth: { ...LAST_HEALTH, featureWarnings: [FEATURE_WARNING] },
      warnings: [FEATURE_WARNING, INSTANCE_RESET_MESSAGE],
      skippedModels: [],
    }

    render(<EndpointTestResult test={test} />)

    expect(screen.getByText(EMPTY_MODELS_MESSAGE)).toBeTruthy()
    expect(screen.getByText(FEATURE_WARNING)).toBeTruthy()
    expect(screen.getByText(INSTANCE_RESET_MESSAGE)).toBeTruthy()
    expect(screen.queryByText(/0 video, 0 image models/)).toBeNull()
  })

  it('shows skipped models with their reasons', () => {
    const test: EndpointTestData = {
      ok: true,
      error: null,
      serverVersion: '0.39.2',
      videoCount: 1,
      imageCount: 0,
      authRequired: false,
      lanAllowed: true,
      instanceId: '68a2f891-89db-4162-8292-b50bbe9863d1',
      lastHealth: LAST_HEALTH,
      warnings: [],
      skippedModels: [{ id: 'bad-model', reason: 'kind: Invalid option' }],
    }

    render(<EndpointTestResult test={test} />)

    expect(screen.getByText('1 model skipped').getAttribute('title')).toContain(
      'bad-model: kind: Invalid option',
    )
  })
})

describe('endpoint token removal', () => {
  it('marks the stored token for removal and clears the flag when typing', () => {
    const onChange = vi.fn()
    const withToken = row({ hasToken: true, tokenHint: '1234' })

    const first = render(
      <EndpointRow row={withToken} rows={[withToken]} onChange={onChange} onTest={vi.fn()} />,
    )

    fireEvent.click(screen.getByText('Remove token'))

    expect(onChange).toHaveBeenCalledWith('row-1', { isTokenRemoved: true, tokenValue: '' })

    first.unmount()
    onChange.mockClear()

    const removing = row({ hasToken: true, tokenHint: '1234', isTokenRemoved: true })

    render(<EndpointRow row={removing} rows={[removing]} onChange={onChange} onTest={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Token (optional)'), {
      target: { value: 'new-token' },
    })

    expect(onChange).toHaveBeenCalledWith('row-1', {
      tokenValue: 'new-token',
      isTokenRemoved: false,
    })
  })

  it('shows remove only when a token is stored, even without a hint', () => {
    const hinted = row({ hasToken: false, tokenHint: '1234' })

    const first = render(
      <EndpointRow row={hinted} rows={[hinted]} onChange={vi.fn()} onTest={vi.fn()} />,
    )

    expect(screen.queryByText('Remove token')).toBeNull()

    first.unmount()

    const shortToken = row({ hasToken: true, tokenHint: null })

    render(<EndpointRow row={shortToken} rows={[shortToken]} onChange={vi.fn()} onTest={vi.fn()} />)

    expect(screen.getByText('Remove token')).toBeTruthy()
  })
})
