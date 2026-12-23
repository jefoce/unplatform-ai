import { mutate } from 'swr'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { editStackKey } from '@/lib/api/swr-keys'

import { cancelToolRun } from './tool-run-status'
import { trackToolRun } from './tool-run-track'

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

/**
 * Refreshes the edit stack SWR entry for one record.
 */
export function refreshToolStack(recordId: string): Promise<unknown> {
  return mutate(editStackKey(recordId))
}

/**
 * Cancels every active run and settles each row from the server outcome.
 */
export async function cancelToolRuns(ids: readonly string[]): Promise<void> {
  await Promise.all(
    ids.map((id) => {
      return cancelToolRun(id)
    }),
  )
}
