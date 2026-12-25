import 'server-only'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import {
  ENDPOINT_REMOVED_TEXT,
  MLX_INTERRUPTED_TEXT,
  MLX_REMOVED_TEXT,
  MLX_UPDATE_FAILED_TEXT,
} from '@/core/provider-errors/app'
import type { GenerationRecord } from '@/core/schemas/generation-record'

import { mlxSystemEndpoint } from '../mlx/system-endpoint'
import { instanceIdOf } from '../providers/custom/record-instance'
import { writeTransientOffline } from './transient-offline'

/**
 * Why a run ended without its endpoint. On this Mac a run from before this start ended with the
 * app, and a newer one lost its model or the engine.
 */
export function endpointGoneText(record: GenerationRecord): string {
  if (instanceIdOf(record) !== MLX_ENDPOINT_ID) {
    return ENDPOINT_REMOVED_TEXT
  }

  const startedAt = Date.now() - process.uptime() * 1000

  if (Date.parse(record.createdAt) < startedAt) {
    return MLX_INTERRUPTED_TEXT
  }

  return MLX_REMOVED_TEXT
}

/** The MLX engine starts after the poller, and an update of it can take minutes. */
export function isEndpointStarting(instanceId: string): boolean {
  return instanceId === MLX_ENDPOINT_ID && mlxSystemEndpoint.isStarting
}

const UPDATE_TEXT = {
  running: 'The MLX engine is being updated',
  failed: MLX_UPDATE_FAILED_TEXT,
}

/** Tells the user why a clip waits. A normal start takes seconds and says nothing. */
export async function noteEndpointStarting(id: string): Promise<void> {
  const { update } = mlxSystemEndpoint

  if (update !== 'none') {
    await writeTransientOffline(id, new Error(UPDATE_TEXT[update]))
  }
}
