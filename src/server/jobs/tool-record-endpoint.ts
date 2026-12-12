import 'server-only'

import { isNil } from 'lodash-es'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord } from '@/core/schemas/tool-record'

import { getEndpoint } from '../providers/custom/endpoint-source'

/**
 * Endpoint a tool record is bound to, or null when it has none.
 */
export async function recordEndpoint(record: ToolRecord): Promise<CustomEndpoint | null> {
  const endpointId = record.binding?.endpointId

  if (isNil(endpointId)) {
    return null
  }

  return getEndpoint(endpointId)
}
