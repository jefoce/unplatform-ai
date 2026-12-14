import 'server-only'

import { isNil, isUndefined } from 'lodash-es'

import type { EndpointTestBody } from '@/core/api/endpoints'

import { getEndpointSync } from '../providers/custom/endpoint-source'
import { readEndpointToken } from './endpoint-tokens'

export function isSavedEndpointUrl(params: EndpointTestBody, baseUrl: string): boolean {
  if (isNil(params.endpointId)) {
    return true
  }

  if (getEndpointSync(params.endpointId)?.baseUrl !== baseUrl) {
    return false
  }

  if (!isUndefined(params.token)) {
    return params.token === readEndpointToken(params.endpointId)
  }

  return true
}

export function resolveEndpointTestToken(
  params: EndpointTestBody,
  isSavedEndpoint: boolean,
): string | null {
  if (!isUndefined(params.token)) {
    const token = params.token?.trim() ?? ''

    if (token === '') {
      return null
    }

    return token
  }

  if (!isSavedEndpoint || isNil(params.endpointId)) {
    return null
  }

  return readEndpointToken(params.endpointId)
}
