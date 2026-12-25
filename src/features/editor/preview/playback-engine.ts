import { isNil } from 'lodash-es'

import { isClipActive, projectDurationSec, sourceTimeAt } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'

import { isPlayerReady, waitUntil } from './clip-player'
import { DriftRecorder } from './drift-recorder'
import { PlayerSync } from './player-sync'
import type { SoundBoard } from './sound-board'

/**
 * Share of the difference to the audio clock taken over per frame. That clock reads in steps of
 * some milliseconds, and following it faster would make every movement tremble.
 */
const CLOCK_SLEW = 0.02

/** A larger jump means the sound stopped for a moment, for example after sleep. */
const CLOCK_JUMP_SEC = 0.25

/** The clock text does not need every frame. */
const TIME_UPDATE_MS = 100

/** Longest wait for players to load. */
const LOAD_WAIT_MS = 5000

/** Part of a frame added to a resting video. A seek to the exact edge may show the frame before. */
const REST_OFFSET = 0.3

interface EngineParams {
  getProject: () => EditorProject | null

  /** Videos that should be loaded around a time. */
  videosNear: (timelineSec: number) => EditorClip[]

  /** Video players by clip id. */
  players: ReadonlyMap<string, HTMLVideoElement>
  board: SoundBoard
  onDraw: (timelineSec: number) => void
  onTime: (timelineSec: number) => void
  onPlaying: (isPlaying: boolean) => void
}

/**
 * Runs the preview. The clock counts on `performance.now()` for smooth motion and follows
 * the sound that is really heard. Videos follow the clock.
 */
export class PlaybackEngine {
  readonly recorder = new DriftRecorder()
  readonly sync = new PlayerSync()
  private readonly params: EngineParams
  private anchorSec = 0
  private anchorAt = 0
  private isRunning = false

  /** Place where the running play began. The sound starts a moment later, the playhead waits there. */
  private startSec = 0

  /** Changes on every play and pause, so an older start that still loads gives up. */
  private runId = 0
  private isWanted = false
  private frame = 0
  private timeSentAt = 0

  constructor(params: EngineParams) {
    this.params = params
  }

  get board(): SoundBoard {
    return this.params.board
  }

  timeAt(now: number): number {
    if (!this.isRunning) {
      return this.anchorSec
    }

    return Math.max(this.startSec, this.clockAt(now))
  }

  async play(): Promise<void> {
    const project = this.params.getProject()

    if (isNil(project) || this.isWanted || projectDurationSec(project) === 0) {
      return
    }

    const runId = this.begin()

    if (this.anchorSec >= projectDurationSec(project) - 1 / project.fps) {
      this.anchorSec = 0
    }

    await this.params.board.open()
    this.showStill()

    await waitUntil(() => {
      return this.isLoaded()
    }, LOAD_WAIT_MS)

    const delaySec = await this.params.board.start(project, this.anchorSec)

    if (runId !== this.runId) {
      this.params.board.stop()

      return
    }

    this.startSec = this.anchorSec
    this.anchorAt = performance.now() + delaySec * 1000
    this.isRunning = true
    this.sync.restart(this.activeVideos(), this.anchorSec)
    this.frame = requestAnimationFrame(this.tick)
  }

  pause(): void {
    this.anchorSec = this.timeAt(performance.now())
    this.isRunning = false
    this.isWanted = false
    this.runId += 1
    cancelAnimationFrame(this.frame)
    this.params.board.stop()

    for (const player of this.params.players.values()) {
      player.pause()
    }

    this.params.onPlaying(false)
    this.showStill()
  }

  /** Moves the playhead. A running preview goes on from the new place. */
  scrub(timelineSec: number): void {
    const isResuming = this.isWanted

    if (isResuming) {
      this.pause()
    }

    this.anchorSec = timelineSec
    this.showStill()

    if (isResuming) {
      void this.play()
    }
  }

  /** Shows the frame under a resting playhead, also after an edit or a finished seek. */
  showStill(): void {
    if (this.isRunning) {
      return
    }

    this.params.onTime(this.anchorSec)

    for (const clip of this.activeVideos()) {
      const player = this.params.players.get(clip.id)
      const wanted = this.restTime(clip)

      if (!isNil(player) && !player.seeking && Math.abs(player.currentTime - wanted) > 0.001) {
        player.currentTime = wanted
      }
    }

    this.params.onDraw(this.anchorSec)
  }

  private begin(): number {
    this.isWanted = true
    this.runId += 1
    this.params.onPlaying(true)

    return this.runId
  }

  private restTime(clip: EditorClip): number {
    const fps = this.params.getProject()?.fps ?? 1

    return (
      sourceTimeAt({ clip, fps, timelineSec: this.anchorSec }) + (REST_OFFSET / fps) * clip.speed
    )
  }

  private activeVideos(): EditorClip[] {
    const project = this.params.getProject()

    if (isNil(project)) {
      return []
    }

    const frame = Math.floor(this.anchorSec * project.fps + 0.001)

    return this.params.videosNear(this.anchorSec).filter((clip) => {
      return isClipActive(clip, frame)
    })
  }

  private isLoaded(): boolean {
    return this.activeVideos().every((clip) => {
      const player = this.params.players.get(clip.id)

      if (isNil(player) || !isPlayerReady(player)) {
        return false
      }

      return Math.abs(player.currentTime - this.restTime(clip)) < 0.05
    })
  }

  /** `now` is the time of the frame on screen. The time of the call varies with the work before it. */
  private readonly tick = (now: number): void => {
    const project = this.params.getProject()

    this.followSound(now)

    const timelineSec = this.timeAt(now)

    if (isNil(project) || timelineSec >= projectDurationSec(project)) {
      this.pause()

      return
    }

    this.syncVideos(project, now)
    this.params.board.update(project, timelineSec)
    this.params.onDraw(timelineSec)

    if (now - this.timeSentAt >= TIME_UPDATE_MS) {
      this.timeSentAt = now
      this.params.onTime(timelineSec)
    }

    this.frame = requestAnimationFrame(this.tick)
  }

  private followSound(now: number): void {
    const heardSec = this.params.board.heardSec()

    if (isNil(heardSec)) {
      return
    }

    const driftSec = heardSec + (now - performance.now()) / 1000 - this.clockAt(now)
    const isJump = Math.abs(driftSec) > CLOCK_JUMP_SEC

    this.recorder.add('sound clock', driftSec)
    const share = isJump ? 1 : CLOCK_SLEW

    this.anchorSec += driftSec * share
  }

  /** Before the first sample this is still behind the place where it starts. */
  private clockAt(now: number): number {
    return this.anchorSec + (now - this.anchorAt) / 1000
  }

  private syncVideos(project: EditorProject, now: number): void {
    const { fps } = project
    const clockSec = this.clockAt(now)
    const timelineSec = this.timeAt(now)

    for (const clip of this.params.videosNear(timelineSec)) {
      const player = this.params.players.get(clip.id)

      if (isNil(player)) {
        continue
      }

      const target = { clip, player, timelineSec: clockSec, fps }
      const driftSec = this.sync.run(target)

      if (isNil(driftSec)) {
        continue
      }

      // Lead-in frames are hidden, so they do not count.
      if (isClipActive(clip, Math.floor(clockSec * fps))) {
        this.recorder.add(clip.id, driftSec)
      }

      this.sync.correct(target, driftSec)
    }
  }
}
