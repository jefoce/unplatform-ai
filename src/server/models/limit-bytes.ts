import 'server-only'

type BytePipe = (source: AsyncIterable<Uint8Array>) => AsyncGenerator<Uint8Array>

/** Ends a download that sends more than the file has, before it fills the disk. */
export function limitBytes(max: number, tooLarge: () => Error): BytePipe {
  return async function* limited(source) {
    let seen = 0

    for await (const chunk of source) {
      seen += chunk.length

      if (seen > max) {
        throw tooLarge()
      }

      yield chunk
    }
  }
}
