import 'server-only'

import { isNil } from 'lodash-es'

import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { globalState } from '../global-state'

interface SystemEndpoint {
  port: number | null
  token: string
  isEnabled: boolean

  /** Runs of an earlier session are not lost yet: their results come back with the engine. */
  isStarting: boolean

  /** The start waits for a new engine, which can take minutes or fail. */
  update: 'none' | 'running' | 'failed'
}

/** Set by the MLX server. Kept apart so the endpoint list never imports the engine. */
export const mlxSystemEndpoint = globalState<SystemEndpoint>('mlxSystemEndpoint', () => {
  return { port: null, token: '', isEnabled: false, isStarting: true, update: 'none' }
})

/** The user's endpoints, plus the MLX engine while it has a model. Never changes the input. */
export function withMlxEndpoint(endpoints: readonly CustomEndpoint[]): CustomEndpoint[] {
  const mlx = mlxEndpoint()

  if (isNil(mlx)) {
    return [...endpoints]
  }

  return [...endpoints, mlx]
}

/** The MLX engine as one more endpoint, or null while it has no model to offer. */
function mlxEndpoint(): CustomEndpoint | null {
  const { port, isEnabled } = mlxSystemEndpoint

  if (isNil(port) || !isEnabled) {
    return null
  }

  return {
    id: MLX_ENDPOINT_ID,
    label: 'Apple Silicon (MLX)',
    badge: 'MLX',
    baseUrl: `http://127.0.0.1:${port}`,
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
  }
}
