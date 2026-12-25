import 'server-only'

import type { ProgressEvent } from '@/core/editor/api'
import { messageOf } from '@/core/errors'

/** What a long job gets from the request that started it. */
export interface EventRun {
  onProgress: (percent: number) => void

  /** Fires when the page stops waiting. */
  signal: AbortSignal
}

/**
 * Answers a long job line by line: progress first, the result or an error last.
 * Closing the connection cancels the job, so nothing has to be stored about it.
 */
export function eventStream(
  request: Request,
  run: (params: EventRun) => Promise<unknown>,
): Response {
  const encoder = new TextEncoder()
  const { signal } = request

  const body = new ReadableStream<Uint8Array>({
    start: async (controller) => {
      const send = (event: ProgressEvent) => {
        if (!signal.aborted) {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
        }
      }

      try {
        const result = await run({
          signal,
          onProgress: (percent) => {
            send({ type: 'progress', percent })
          },
        })

        send({ type: 'result', result })
      } catch (error) {
        send({ type: 'error', error: messageOf(error) })
      }

      if (!signal.aborted) {
        controller.close()
      }
    },
  })

  return new Response(body, {
    headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' },
  })
}
