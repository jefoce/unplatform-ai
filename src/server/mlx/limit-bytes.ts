import 'server-only'

import { RefusedDownloadError } from './transfer-retry'

type BytePipe = (source: AsyncIterable<Uint8Array>) => AsyncGenerator<Uint8Array>

/** Ends a download that sends more than the file has, before it fills the disk. */
export function limitBytes(max: number): BytePipe {
  return async function* limited(source) {
    let seen = 0

    for await (const chunk of source) {
      seen += chunk.length

      if (seen > max) {
        throw new RefusedDownloadError('The site sent more than the file should have.')
      }

      yield chunk
    }
  }
}
