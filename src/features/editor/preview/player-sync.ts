import { isNil } from 'lodash-es'

import { syncAction } from '@/core/editor/sync'
import { isClipActive, sourceTimeAt, timelineTimeAt } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'

import { isPlayerReady, leadInSec, parkPlayer, startPlayer } from './clip-player'

/** Time a player gets after a start before anyone judges it. */
const START_SETTLE_MS = 300

/** A late player waits this far ahead of the clock, loaded and paused. */
const JOIN_AHEAD_SEC = 0.35

/** Longest time between `play()` and the first moving frame that is believed. */
const MAX_LAG_SEC = 0.15

/** Share of a measured start error that goes into the next guess. */
const LAG_LEARNING = 0.5

export interface SyncTarget {
  clip: EditorClip
  player: HTMLVideoElement
  timelineSec: number
  fps: number
}

/** Keeps the video players on the clock. The clock itself comes from the mixer. */
export class PlayerSync {
  joinCount = 0

  /** Start delay of a player, learned from every start. */
  private lagSec = 0
  private readonly startedAt = new Map<string, number>()
  private readonly joinAtSec = new Map<string, number>()
  private readonly unmeasured = new Set<string>()

  /** Clips under a resting playhead start together when the clock reaches this time. */
  restart(clips: EditorClip[], timelineSec: number): void {
    this.joinAtSec.clear()
    this.startedAt.clear()
    this.unmeasured.clear()

    for (const { id } of clips) {
      this.joinAtSec.set(id, timelineSec)
    }
  }

  /** Starts or parks a player. Returns its drift once it can be compared, else null. */
  run(target: SyncTarget): number | null {
    const { clip, player, timelineSec, fps } = target
    const joinSec = this.joinAtSec.get(clip.id)
    const isActive = !isNil(joinSec) || isClipActive(clip, Math.floor(timelineSec * fps))
    const waitSec = clip.startFrame / fps - timelineSec
    const isLeadingIn = waitSec > 0 && waitSec <= leadInSec(clip)

    if ((!isActive && !isLeadingIn) || timelineSec >= this.endSec(target)) {
      this.startedAt.delete(clip.id)
      this.joinAtSec.delete(clip.id)
      parkPlayer({ clip, player, waitSec })

      return null
    }

    if (!isNil(joinSec) && timelineSec < joinSec - this.lagSec) {
      return null
    }

    this.joinAtSec.delete(clip.id)

    if (player.paused) {
      player.playbackRate = clip.speed
      this.startedAt.set(clip.id, performance.now())
      this.unmeasured.add(clip.id)
      void startPlayer(player)
    }

    if (!isPlayerReady(player)) {
      return null
    }

    return timelineTimeAt({ clip, fps, sourceSec: player.currentTime }) - timelineSec
  }

  correct(target: SyncTarget, driftSec: number): void {
    const { clip, player, timelineSec, fps } = target
    const startedAt = this.startedAt.get(clip.id) ?? 0

    if (performance.now() - startedAt < START_SETTLE_MS) {
      return
    }

    if (this.unmeasured.delete(clip.id)) {
      const lag = this.lagSec - driftSec * LAG_LEARNING

      this.lagSec = Math.min(Math.max(0, lag), MAX_LAG_SEC)
    }

    const exactRate = player.playbackRate / clip.speed
    const isPlain = Math.abs(exactRate - 1) < 0.001
    const rate = isPlain ? 1 : exactRate

    const action = syncAction({
      driftSec,
      rate,
      canRejoin: timelineSec + JOIN_AHEAD_SEC < this.endSec(target),
    })

    if (action.shouldRejoin) {
      const joinSec = timelineSec + JOIN_AHEAD_SEC

      this.joinCount += 1
      this.joinAtSec.set(clip.id, joinSec)
      player.pause()
      player.currentTime = sourceTimeAt({ clip, fps, timelineSec: joinSec })

      return
    }

    const wanted = clip.speed * action.rate

    if (Math.abs(player.playbackRate - wanted) > 0.001) {
      player.playbackRate = wanted
    }
  }

  private endSec(target: SyncTarget): number {
    return (target.clip.startFrame + target.clip.durationFrames) / target.fps
  }
}
