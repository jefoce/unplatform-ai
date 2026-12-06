import type { ToolRecord } from '@/core/schemas/tool-record'

import { trackToolRun } from './tool-run'

/**
 * Starts each request through its tool action, then waits for every run.
 */
export async function runToolRequests<Request>(
  requests: Request[],
  start: (request: Request) => Promise<ToolRecord>,
): Promise<ToolRecord[]> {
  const records = await Promise.all(
    requests.map((request) => {
      return start(request)
    }),
  )

  return Promise.all(
    records.map((record) => {
      return trackToolRun(record.id).onComplete()
    }),
  )
}
