import 'server-only'

import { CUSTOM_PROTOCOL_MESSAGE } from '@/core/providers/custom-messages'

import { customError, upaiMessage } from '../providers/custom/errors'
import {
  endpointResponseError as mapResponseError,
  type ResponseErrorParams,
} from '../providers/custom/http'
import type { ProviderError } from '../providers/provider-error'

interface SizeErrorParams {
  size: number
  maxBytes: number
}

export function endpointSizeError(params: SizeErrorParams): ProviderError {
  const { size, maxBytes } = params
  const mb = Math.ceil(size / (1024 * 1024))
  const maxMb = Math.max(1, Math.floor(maxBytes / (1024 * 1024)))

  return customError({
    kind: 'input',
    status: 413,
    code: 'too_large',
    message: upaiMessage(
      'too_large',
      `The file is too large for ComfyUI (${mb} MB, max ${maxMb} MB). Use a smaller file or raise the limit in ComfyUI.`,
    ),
  })
}

export function endpointProtocolError(): ProviderError {
  return customError({
    kind: 'server',
    status: 0,
    code: 'protocol',
    message: upaiMessage('internal', CUSTOM_PROTOCOL_MESSAGE),
  })
}

/**
 * Custom endpoints store the same text twice, so keep it single.
 */
export function errorTextOf(error: ProviderError): string {
  if (error.message === '' || error.storedMessage === error.message) {
    return error.storedMessage
  }

  return `${error.storedMessage}: ${error.message}`
}

export function endpointResponseError(params: ResponseErrorParams): ProviderError {
  return mapResponseError(params)
}
