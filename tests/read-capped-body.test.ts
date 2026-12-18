import { describe, expect, it } from 'vitest'

import { BodyTooLargeError, readCappedBody } from '../src/server/media/read-capped-body'

interface TrackedStream {
  stream: ReadableStream<Uint8Array>
  state: {
    pulls: number
    isCancelled: boolean
  }
}

function trackedStream(chunks: readonly number[]): TrackedStream {
  const pending = [...chunks]
  const state = { pulls: 0, isCancelled: false }

  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        state.pulls += 1
        const size = pending.shift()

        if (size === undefined) {
          controller.close()

          return
        }

        controller.enqueue(new Uint8Array(size))
      },
      cancel() {
        state.isCancelled = true
      },
    },
    { highWaterMark: 0 },
  )

  return { stream, state }
}

describe('readCappedBody', () => {
  it('rejects an oversized Content-Length without reading chunks', async () => {
    const tracked = trackedStream([1, 1])

    await expect(
      readCappedBody(
        new Response(tracked.stream, {
          headers: { 'content-length': '5' },
        }),
        4,
      ),
    ).rejects.toBeInstanceOf(BodyTooLargeError)

    expect(tracked.state.pulls).toBe(0)
    expect(tracked.state.isCancelled).toBe(true)
  })

  it('rejects an oversized Content-Length with a null body', async () => {
    const res = new Response(null, { headers: { 'content-length': '5' } })

    await expect(readCappedBody(res, 4)).rejects.toBeInstanceOf(BodyTooLargeError)
  })

  it('stops a chunked body after the cap and cancels the reader', async () => {
    const tracked = trackedStream([2, 2, 1, 1])

    await expect(readCappedBody(new Response(tracked.stream), 4)).rejects.toBeInstanceOf(
      BodyTooLargeError,
    )

    expect(tracked.state.pulls).toBe(3)
    expect(tracked.state.isCancelled).toBe(true)
  })

  it('accepts a body exactly at the cap', async () => {
    const tracked = trackedStream([2, 2])

    await expect(readCappedBody(new Response(tracked.stream), 4)).resolves.toEqual(
      Buffer.from(new Uint8Array(4)),
    )
  })

  it('rejects a stream that grows past a declared Content-Length under the cap', async () => {
    const tracked = trackedStream([2, 3])

    await expect(
      readCappedBody(
        new Response(tracked.stream, {
          headers: { 'content-length': '4' },
        }),
        4,
      ),
    ).rejects.toBeInstanceOf(BodyTooLargeError)

    expect(tracked.state.isCancelled).toBe(true)
  })
})
