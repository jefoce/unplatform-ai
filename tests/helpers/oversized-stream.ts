export interface StreamRequestInit extends RequestInit {
  duplex: 'half'
}

/**
 * One chunk just over the cap, so no content-length is declared.
 */
export function streamOver(capBytes: number): ReadableStream<Uint8Array> {
  const chunk = new Uint8Array(capBytes + 1)
  let isSent = false

  return new ReadableStream({
    pull(controller) {
      if (isSent) {
        controller.close()

        return
      }

      isSent = true
      controller.enqueue(chunk)
    },
  })
}
