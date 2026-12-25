'use client'

import { isNil, sortBy, sumBy } from 'lodash-es'

import {
  pieceClip,
  type PreviewMode,
  type PreviewPiece,
  previewPieces,
  previewSize,
} from '@/core/editor/preview-pieces'
import type { EditorProject } from '@/core/editor/types'
import { fetchPreviewPiece } from '@/lib/api/editor'

import { forgetTitles, sendTitles } from '../title/title-frames'
import { type StoredPiece, usePreviewMemory } from './preview-memory-store'

/** Most memory the finished pieces may use. */
const BUDGET_BYTES = { performance: 256 * 1024 ** 2, quality: 768 * 1024 ** 2 } satisfies Record<
  PreviewMode,
  number
>

/** Edits often come in groups, so the first render waits a moment. */
const REST_MS = 600

type TimerId = ReturnType<typeof setTimeout>

interface PieceRun {
  key: string
  controller: AbortController
}

let nextId = 0

/**
 * Renders the timeline piece by piece while the preview rests and keeps the result in memory.
 * Pieces are found by what they show, so undo brings back finished ones at once.
 */
class PreviewMemory {
  private readonly pieces = new Map<string, StoredPiece>()
  private project: EditorProject | null = null
  private timeSec = 0
  private isBusy = false
  private isPaused = false

  /** Pieces that could not be rendered, for example with a missing file. They wait for an edit. */
  private readonly failed = new Set<string>()
  private running: PieceRun | null = null
  private timer: TimerId | undefined

  /** Follows an edit. Pieces that still fit are ready at once. */
  setProject(project: EditorProject | null): void {
    this.project = project
    this.failed.clear()
    this.publish()
    this.dropStaleRun()
    this.wake()
  }

  /** Rendering stops while the preview plays, so both never fight for the processor. */
  setPlaying(isPlaying: boolean): void {
    this.isPaused = isPlaying

    if (isPlaying) {
      this.running?.controller.abort()

      return
    }

    this.wake()
  }

  setTime(timeSec: number): void {
    this.timeSec = timeSec
  }

  clear(): void {
    clearTimeout(this.timer)
    this.running?.controller.abort()

    for (const piece of this.pieces.values()) {
      URL.revokeObjectURL(piece.url)
    }

    this.pieces.clear()
    this.project = null
    usePreviewMemory.setState({ ready: [], bytes: 0 })
  }

  private wanted(): PreviewPiece[] {
    const { mode, isEnabled } = usePreviewMemory.getState()

    if (isNil(this.project) || !isEnabled) {
      return []
    }

    return previewPieces(this.project, mode)
  }

  private publish(): void {
    const ready = this.wanted().flatMap((piece) => {
      const stored = this.pieces.get(piece.key)

      if (isNil(stored)) {
        return []
      }

      return [stored]
    })

    usePreviewMemory.setState({ ready, bytes: sumBy([...this.pieces.values()], 'bytes') })
  }

  private dropStaleRun(): void {
    const { running } = this

    if (isNil(running)) {
      return
    }

    const isStillWanted = this.wanted().some((piece) => {
      return piece.key === running.key
    })

    if (!isStillWanted) {
      running.controller.abort()
    }
  }

  private wake(): void {
    clearTimeout(this.timer)

    this.timer = setTimeout(() => {
      void this.work()
    }, REST_MS)
  }

  private distance(fromFrame: number): number {
    const seconds = fromFrame / (this.project?.fps ?? 1) - this.timeSec

    // What comes next matters more than what has passed.
    if (seconds >= -4) {
      return Math.abs(seconds)
    }

    return 1000 - seconds
  }

  private nextPiece(): PreviewPiece | null {
    const missing = this.wanted().filter((piece) => {
      return !this.pieces.has(piece.key) && !this.failed.has(piece.key)
    })

    const [next] = sortBy(missing, (piece) => {
      return this.distance(piece.fromFrame)
    })

    return next ?? null
  }

  private async work(): Promise<void> {
    if (this.isBusy) {
      return
    }

    this.isBusy = true

    try {
      let piece = this.nextPiece()

      while (!isNil(piece) && !this.isPaused && this.hasRoom(piece)) {
        await this.render(piece)
        piece = this.nextPiece()
      }
    } finally {
      this.isBusy = false
      usePreviewMemory.setState({ isRendering: false })
    }
  }

  private async render(piece: PreviewPiece): Promise<void> {
    const { project } = this

    if (isNil(project)) {
      return
    }

    const { mode } = usePreviewMemory.getState()
    const size = previewSize(project.size, mode)
    const small = { ...project, size }
    const controller = new AbortController()

    this.running = { key: piece.key, controller }
    usePreviewMemory.setState({ isRendering: true })

    try {
      const span = { fromFrame: piece.fromFrame - piece.leadFrames, toFrame: piece.toFrame }
      const titles = await sendTitles({ project: small, span, signal: controller.signal })

      const blob = await fetchPreviewPiece(
        { project: small, mode, ...span, titles },
        controller.signal,
      )

      nextId += 1

      this.pieces.set(piece.key, {
        clip: pieceClip(piece, { id: `memory-${nextId}`, fps: project.fps, size }),
        url: URL.createObjectURL(blob),
        bytes: blob.size,
      })
    } catch {
      // An edit stops the render on purpose. Anything else counts, so a broken file can't loop.
      if (!controller.signal.aborted) {
        forgetTitles()
        this.failed.add(piece.key)
      }
    } finally {
      this.running = null
    }

    this.trim()
    this.publish()
  }

  /** Full memory takes a new piece only when a farther or outdated one can go. */
  private hasRoom(piece: PreviewPiece): boolean {
    const { mode } = usePreviewMemory.getState()
    const used = sumBy([...this.pieces.values()], 'bytes')

    if (used < BUDGET_BYTES[mode] * 0.95) {
      return true
    }

    return [...this.byWorth()].some(([, stored]) => {
      return this.worth(stored) > this.distance(piece.fromFrame) + 4
    })
  }

  private worth(stored: StoredPiece): number {
    if (usePreviewMemory.getState().ready.includes(stored)) {
      return this.distance(stored.clip.startFrame)
    }

    return 10_000
  }

  /** Least useful first. */
  private byWorth(): [string, StoredPiece][] {
    return sortBy([...this.pieces.entries()], ([, stored]) => {
      return -this.worth(stored)
    })
  }

  private trim(): void {
    const { mode } = usePreviewMemory.getState()
    let used = sumBy([...this.pieces.values()], 'bytes')

    for (const [key, stored] of this.byWorth()) {
      if (used <= BUDGET_BYTES[mode]) {
        return
      }

      used -= stored.bytes
      URL.revokeObjectURL(stored.url)
      this.pieces.delete(key)
    }
  }
}

export const previewMemory = new PreviewMemory()
