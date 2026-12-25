import { describe, expect, it } from 'vitest'

import { recordFriendlyError } from '@/core/provider-errors'
import { MLX_INTERRUPTED_TEXT, MLX_REMOVED_TEXT } from '@/core/provider-errors/app'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { endpointGoneText } from '@/server/jobs/endpoint-gone'

function recordFrom(instanceId: string, ageMs: number): GenerationRecord {
  return {
    createdAt: new Date(Date.now() - ageMs).toISOString(),
    provider: 'custom',
    source: { kind: 'custom', instanceId },
    input: { presetId: `custom.${instanceId}.model` },
  } as unknown as GenerationRecord
}

function textOf(raw: string): string {
  const { title, hint } = recordFriendlyError({
    kind: 'video',
    presetId: 'custom.mlx.model',
    provider: 'custom',
    raw,
  })

  return `${title} ${hint ?? ''}`
}

describe('a run that lost its engine', () => {
  it('says whether the app closed or the model was removed', () => {
    const sinceStart = process.uptime() * 1000

    expect(endpointGoneText(recordFrom('mlx', sinceStart + 60_000))).toBe(MLX_INTERRUPTED_TEXT)
    expect(endpointGoneText(recordFrom('mlx', 0))).toBe(MLX_REMOVED_TEXT)
    expect(endpointGoneText(recordFrom('cu1', 0))).toContain('endpoint_removed')
  })

  it('shows the reason on the card, without its prefix', () => {
    expect(textOf(MLX_INTERRUPTED_TEXT)).toBe(
      'This run was stopped. The app closed during this run. Run it again.',
    )

    expect(textOf('upai:job_failed: MLX: Input: The audio track could not be read.')).toBe(
      'The engine cannot use one of the inputs. The audio track could not be read.',
    )
  })
})
