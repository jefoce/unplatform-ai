import { isNil } from 'lodash-es'

import { ProgressEventSchema } from '@/core/editor/api'

export interface ProgressRequest {
  signal: AbortSignal
  onProgress: (percent: number) => void
}

/** Reads the answer of a long job line by line, so progress shows at once. */
export async function readProgressJob(
  response: Response,
  request: ProgressRequest,
): Promise<unknown> {
  if (!response.ok || isNil(response.body)) {
    throw new Error('The server could not start this')
  }

  const lines = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let rest = ''

  for (;;) {
    const { done: isDone, value = '' } = await lines.read()
    const parts = (rest + value).split('\n')

    rest = parts.pop() ?? ''

    for (const line of parts) {
      const event = ProgressEventSchema.parse(JSON.parse(line))

      if (event.type === 'result') {
        return event.result
      }

      if (event.type === 'error') {
        throw new Error(event.error)
      }

      request.onProgress(event.percent)
    }

    if (isDone) {
      throw new Error('The answer stopped early')
    }
  }
}
