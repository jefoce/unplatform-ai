import { isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'

const pending = new Map<string, Promise<ToolRecord>>()

/**
 * Shares one in-flight start per body, so a double click posts once.
 */
export function startToolOnce(
  body: ToolCreateBody,
  run: (body: ToolCreateBody) => Promise<ToolRecord>,
): Promise<ToolRecord> {
  const key = JSON.stringify(body)
  const queued = pending.get(key)

  if (!isNil(queued)) {
    return queued
  }

  const request = run(body)

  pending.set(key, request)

  return request.finally(() => {
    pending.delete(key)
  })
}
