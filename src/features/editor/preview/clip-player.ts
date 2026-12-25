import { isNil } from 'lodash-es'

import type { EditorClip } from '@/core/editor/types'

/** `HTMLMediaElement.HAVE_CURRENT_DATA`. Below it the player shows nothing new. */
const HAVE_CURRENT_DATA = 2
const PREROLL_SEC = 1

/** A clip starts this much early and hidden, so it already moves at the cut. */
const LEAD_IN_SEC = 0.5

/** Timeline seconds a video runs hidden before its cut. It needs spare source for that. */
export function leadInSec(clip: EditorClip): number {
  return Math.min(LEAD_IN_SEC, clip.sourceInSec / clip.speed)
}

/** True once a player has a frame to show and no seek is running. */
export function isPlayerReady(player: HTMLMediaElement): boolean {
  return player.readyState >= HAVE_CURRENT_DATA && !player.seeking
}

function nextFrame(): Promise<number> {
  return new Promise((resolve) => {
    requestAnimationFrame(resolve)
  })
}

/** Waits until a test passes, but never longer than the limit. */
export async function waitUntil(test: () => boolean, limitMs: number): Promise<void> {
  const giveUpAt = performance.now() + limitMs

  while (!test() && performance.now() < giveUpAt) {
    await nextFrame()
  }
}

interface ParkParams {
  clip: EditorClip
  player: HTMLMediaElement
  waitSec: number
}

/** Pauses a player outside its range and loads its first frame ahead of time. */
export function parkPlayer(params: ParkParams): void {
  const { clip, player, waitSec } = params
  const parkSec = clip.sourceInSec - leadInSec(clip) * clip.speed
  const isNext = waitSec > 0 && waitSec < PREROLL_SEC + LEAD_IN_SEC

  if (!player.paused) {
    player.pause()
  }

  if (isNext && Math.abs(player.currentTime - parkSec) >= 0.001 && !player.seeking) {
    player.currentTime = parkSec
  }
}

export function startPlayer(player: HTMLMediaElement | undefined): Promise<void> {
  // The sound of a file can be longer than its picture. A player at its end shows the last frame,
  // and starting it again would show the first ones instead.
  if (isNil(player) || player.ended) {
    return Promise.resolve()
  }

  // A newer seek or pause rejects the play call. The clock loop starts it again when needed.
  return player.play().catch(() => {})
}
