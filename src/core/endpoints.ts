import { isNil } from 'lodash-es'

/**
 * The Apple Silicon engine acts as an endpoint the app runs itself.
 * It is never listed or saved with the user's endpoints.
 */
export const MLX_ENDPOINT_ID = 'mlx'

export const ENDPOINT_HEALTH_STATES = [
  'ok',
  'unreachable',
  'unauthorized',
  'forbidden',
  'protocol',
] as const

export type EndpointHealthStatus = (typeof ENDPOINT_HEALTH_STATES)[number]

const OFFLINE_ENDPOINT_HEALTH_STATES: readonly EndpointHealthStatus[] = [
  'unreachable',
  'forbidden',
  'unauthorized',
]

export interface EndpointHealthState {
  state: EndpointHealthStatus
  checkedAt: string
  message: string | null
}

/** States that close the endpoint for the Generate gate and the offline pill. */
export function isOfflineHealthStatus(
  status: EndpointHealthStatus | 'unknown' | 'checking' | null | undefined,
): boolean {
  if (isNil(status) || status === 'unknown' || status === 'checking') {
    return false
  }

  return OFFLINE_ENDPOINT_HEALTH_STATES.includes(status)
}

/**
 * True when a pack reports a new instance id over the saved one.
 */
export function didEndpointInstanceChange(
  savedInstanceId: string | null | undefined,
  incomingInstanceId: string | null | undefined,
): boolean {
  if (isNil(incomingInstanceId) || incomingInstanceId === '') {
    return false
  }

  if (isNil(savedInstanceId) || savedInstanceId === '') {
    return false
  }

  return savedInstanceId !== incomingInstanceId
}
