// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import * as catalog from '@/core/catalog'
import { endpointText, presetText } from '@/core/mlx/mlx-text'
import { errorRulesOf } from '@/core/presets/custom/errors'
import { MLX_ERROR_RULES } from '@/core/presets/custom/errors-mlx'
import { friendlyError, recordFriendlyError } from '@/core/provider-errors'
import * as messages from '@/core/providers/custom-messages'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { menuEntries } from '@/features/history/actions/menu-entries'
import { stopRecord } from '@/features/history/actions/record-menu-actions'
import { useLiveProgressStore } from '@/features/history/list/live-progress-store'
import { endpointOfflineView, videoStatusView } from '@/features/history/status/status-view'
import { StatusOverlay } from '@/features/history/status/StatusOverlay'

const { cancelGeneration, confirmAction } = vi.hoisted(() => {
  return { cancelGeneration: vi.fn(), confirmAction: vi.fn() }
})

vi.mock('@/features/generator/generate/cancel-generation', () => {
  return { cancelGeneration }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction }
})

const MLX = 'custom.mlx.ltx'
const COMFY = 'custom.cu1.ltx'
const COMFY_NAME = /comfy/i

const CODES = [
  'unauthorized',
  'forbidden',
  'invalid_request',
  'model_not_found',
  'workflow_invalid',
  'insufficient_storage',
  'too_large',
  'queue_full',
  'job_not_found',
  'job_failed',
  'comfy_unavailable',
  'config_invalid',
  'timeout',
  'internal',
  'endpoint_removed',
] as const

function record(presetId: string, percent = 15): GenerationRecord {
  return {
    id: 'r1',
    status: 'in_progress',
    provider: 'custom',
    source: { kind: 'custom', instanceId: 'mlx' },
    input: {
      presetId,
      aspectRatio: '1:1',
      frames: { start: null, end: null },
      references: [],
    },
    preset: { id: presetId, title: 'LTX' },
    progress: { percent, queuePosition: null, waitingOn: null },
  } as unknown as GenerationRecord
}

function menuLabels(isLocal: boolean): string[] {
  const entries = menuEntries({
    isVideo: true,
    isImage: false,
    isCompleted: false,
    versionCount: 1,
    revealLabel: '',
    actions: {} as never,
    stop: { isLocal, onStop: vi.fn() },
  })

  return entries.map((entry) => {
    return 'label' in entry ? String(entry.label) : ''
  })
}

beforeEach(() => {
  cancelGeneration.mockReset()
  confirmAction.mockReset()
  useLiveProgressStore.setState({ byId: {} })
})

afterEach(cleanup)

describe('words of a run on this Mac', () => {
  it.each(CODES)('has its own text for the error %s', (code) => {
    const raw = `upai:${code}: ComfyUI said no`
    const params = { kind: 'video', provider: 'custom', raw } as const
    const mlx = recordFriendlyError({ ...params, presetId: MLX })

    expect(`${mlx.title} ${mlx.hint ?? ''}`).not.toMatch(COMFY_NAME)
    expect(mlx.title).not.toBe('Generation failed')
  })

  it('explains a lack of memory although the rules cannot travel as JSON', () => {
    const own = JSON.parse(JSON.stringify(MLX_ERROR_RULES)) as typeof MLX_ERROR_RULES
    const rules = errorRulesOf({ provider: 'custom', presetId: MLX, own })
    const raw = 'upai:job_failed: MLX: Not enough memory. Needs 9 GB.'

    expect(friendlyError({ raw, rules, httpRules: null })).toMatchObject({
      title: 'Not enough memory for this run.',
      hint: 'Needs 9 GB.',
    })
  })

  it('keeps ComfyUI in the texts of a ComfyUI endpoint', () => {
    const raw = 'upai:comfy_unavailable: x'
    const params = { kind: 'video', provider: 'custom', raw } as const

    expect(recordFriendlyError({ ...params, presetId: COMFY }).title).toMatch(COMFY_NAME)
    expect(presetText(COMFY, catalog.CATALOG_MISSING_REASON)).toMatch(COMFY_NAME)
  })

  it('never blocks a model with a reason about ComfyUI', () => {
    const texts = [...Object.values(messages), ...Object.values(catalog)].filter((value) => {
      return typeof value === 'string'
    })

    for (const text of texts) {
      expect(endpointText('mlx', text)).not.toMatch(COMFY_NAME)
    }
  })

  it('has a plain Cancel, which ends the run without a question', async () => {
    expect(menuLabels(true)).toEqual(['Cancel'])
    expect(menuLabels(false)).toEqual(['Stop in ComfyUI'])

    await stopRecord(record(MLX))
    expect(cancelGeneration).toHaveBeenCalledWith('r1')
    expect(confirmAction).not.toHaveBeenCalled()

    confirmAction.mockResolvedValue(false)
    await stopRecord(record(COMFY))
    expect(confirmAction).toHaveBeenCalledTimes(1)
  })

  it('names the engine when it does not answer', () => {
    const view = endpointOfflineView(videoStatusView(record(MLX)))

    expect(view.label).toBe('Waiting for the MLX engine')
    expect(endpointOfflineView(videoStatusView(record(COMFY))).label).toMatch(COMFY_NAME)
  })
})

describe('percent on a card', () => {
  it('is the same in the label and the bar when only the live number moved', () => {
    useLiveProgressStore.setState({ byId: { r1: 53 } })

    const { container } = render(
      <StatusOverlay view={videoStatusView(record(MLX, 15))} recordId="r1" />,
    )

    const bar = container.querySelector<HTMLElement>('[data-status-progress] > div')

    expect(screen.getByText('Generating 53%')).toBeTruthy()
    expect(bar?.style.width).toBe('53%')
  })

  it('is gone once the run was cancelled, and the card says only that', () => {
    const ended = { ...record(MLX, 46), status: 'cancelled', error: 'Job cancelled' } as const

    useLiveProgressStore.setState({ byId: { r1: 46 } })
    const { container } = render(<StatusOverlay view={videoStatusView(ended)} recordId="r1" />)

    expect(container.textContent).toContain('This run was cancelled.')
    expect(container.textContent).not.toMatch(/46%|failed/i)
    expect(container.querySelector('[data-status-progress]')).toBeNull()
  })
})
