import 'server-only'

import { HttpError } from '../../errors'
import type { VideoInfo } from '../video/frames'

/**
 * Refuses clips the 8-bit render would damage without saying so.
 * The browser shows an HDR clip tone mapped, so its preview would not match the result, and
 * the encoder has no transparency.
 */
export function assertGradableVideo(info: Pick<VideoInfo, 'isHdr' | 'hasAlpha'>): void {
  if (info.isHdr) {
    throw new HttpError(400, 'Adjust cannot change HDR videos yet')
  }

  if (info.hasAlpha) {
    throw new HttpError(400, 'Adjust cannot change videos with transparency yet')
  }
}
