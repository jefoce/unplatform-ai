import 'server-only'

import { isNil } from 'lodash-es'

/** A response body over the caller's byte cap. */
export class BodyTooLargeError extends Error {
  constructor() {
    super('Body is larger than the limit')
    this.name = 'BodyTooLargeError'
  }
}

/**
 * Reads at most `capBytes`, so an unbounded body never reaches the parser.
 */
export async function readCappedBody(res: Response, capBytes: number): Promise<Buffer> {
  const declared = res.headers.get('content-length')

  if (!isNil(declared)) {
    const size = Number(declared)

    if (Number.isFinite(size) && size > capBytes) {
      await res.body?.cancel().catch(() => {})

      throw new BodyTooLargeError()
    }
  }

  if (isNil(res.body)) {
    const bytes = Buffer.from(await res.arrayBuffer())

    if (bytes.byteLength > capBytes) {
      throw new BodyTooLargeError()
    }

    return bytes
  }

  const chunks: Buffer[] = []
  let total = 0
  const reader = res.body.getReader()

  for (;;) {
    const { done: isDone, value } = await reader.read()

    if (isDone) {
      break
    }

    total += value.byteLength

    if (total > capBytes) {
      await reader.cancel().catch(() => {})

      throw new BodyTooLargeError()
    }

    chunks.push(Buffer.from(value))
  }

  return Buffer.concat(chunks, total)
}
