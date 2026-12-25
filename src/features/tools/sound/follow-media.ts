import { isNil } from 'lodash-es'

import type { PartsPlayer } from './parts-player'

const CHECK_MS = 200

/** Smaller steps are noise of the clock. A larger one is visible on a speaking face. */
const DRIFT_MAX_SEC = 0.08

const MOVES = ['playing', 'pause', 'seeking', 'seeked', 'waiting', 'ended', 'emptied'] as const

/**
 * Lets the parts replace the sound of a player: they start, stop and jump with it, and its mute
 * button still works. Returns the cleanup, which gives the player its own sound back.
 */
export function followMedia(media: HTMLMediaElement, player: PartsPlayer): () => void {
  const volume = media.volume

  const isRunning = (): boolean => {
    return !media.paused && !media.seeking && !media.ended && media.readyState > 2
  }

  const align = () => {
    if (isRunning()) {
      player.start(media.currentTime)
    } else {
      player.stop()
    }
  }

  const check = () => {
    const position = player.position()

    if (isRunning() === isNil(position)) {
      align()

      return
    }

    if (!isNil(position) && Math.abs(position - media.currentTime) > DRIFT_MAX_SEC) {
      align()

      return
    }

    void player.fill()
  }

  const syncMute = () => {
    player.setMuted(media.muted)
  }

  // Volume instead of mute, so the mute button keeps showing what the person chose.
  media.volume = 0
  syncMute()
  align()

  for (const event of MOVES) {
    media.addEventListener(event, align)
  }

  media.addEventListener('volumechange', syncMute)

  const timer = window.setInterval(check, CHECK_MS)

  return () => {
    window.clearInterval(timer)

    for (const event of MOVES) {
      media.removeEventListener(event, align)
    }

    media.removeEventListener('volumechange', syncMute)
    player.stop()
    media.volume = volume
  }
}
