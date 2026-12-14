'use client'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { BlurPreviewRequest, BlurPreviewResponse } from '@/core/tools/blur-background'
import { previewBlur } from '@/lib/api/tools'

import {
  blurPreviewCacheKey,
  previewRequestOf,
  readPreview,
  rememberPreview,
} from './blur-preview-cache'
import type { BlurPreviewState } from './blur-preview-state'
import { useBlurPreviewStore } from './blur-preview-store'

/**
 * One throttle window for a live drag. A frame starts at most once per window,
 * leading and trailing, so the preview follows the slider without a storm.
 */
const BLUR_PREVIEW_THROTTLE_MS = 60

/**
 * Coalesces a version switch storm into one request for the final version.
 * A slow switch sent a request per version, and the final waited behind them
 * on the one local tool slot.
 */
const BLUR_PREVIEW_VERSION_DEBOUNCE_MS = 300

/**
 * A smaller move is not worth the queue, it cannot show on screen.
 */
const MIN_PREVIEW_STEP = 1

interface PreviewTarget {
  recordId: string
  versionId: string | null
  strength: number
  focus: number | null
  maxSide: number
}

interface PreviewSnapshot {
  image: string
  depth: string | null
  focusDepth: number | null
}

interface LoadPreviewParams {
  request: BlurPreviewRequest
  signal: AbortSignal
  isCurrent: () => boolean
  cacheKey: string
  isPublish: boolean
  onDone: (snapshot: PreviewSnapshot) => void
  onFailed: (error: string) => void
}

interface CommitPreviewParams {
  request: BlurPreviewRequest
  result: BlurPreviewResponse
  cacheKey: string
  isPublish: boolean
  onDone: (snapshot: PreviewSnapshot) => void
}

function commitPreview(params: CommitPreviewParams): void {
  const { request, result, cacheKey, isPublish, onDone } = params

  const snapshot: PreviewSnapshot = {
    image: result.image,
    depth: result.depth ?? null,
    focusDepth: result.focusDepth ?? null,
  }

  const band = result.band ?? null

  rememberPreview(cacheKey, { ...snapshot, band })
  onDone(snapshot)

  if (!isPublish) {
    return
  }

  useBlurPreviewStore.getState().show({
    recordId: request.recordId,
    versionId: request.versionId,
    band,
    ...snapshot,
  })
}

async function loadPreview(params: LoadPreviewParams): Promise<void> {
  const { request, signal, isCurrent, cacheKey, isPublish, onDone, onFailed } = params

  try {
    const result = await previewBlur(request, signal)

    if (signal.aborted || !isCurrent()) {
      return
    }

    commitPreview({ request, result, cacheKey, isPublish, onDone })
  } catch (error) {
    if (signal.aborted || !isCurrent()) {
      return
    }

    onFailed(messageOf(error))
  }
}

/**
 * A focus move counts as a whole step even from Auto, so the frame follows it.
 */
function focusGap(next: number | null, previous: number | null): number {
  if (isNil(next) || isNil(previous)) {
    if (isNil(next) && isNil(previous)) {
      return 0
    }

    return MIN_PREVIEW_STEP
  }

  return Math.abs(next - previous)
}

function isSameSource(next: PreviewTarget, previous: PreviewTarget): boolean {
  return (
    next.recordId === previous.recordId &&
    next.versionId === previous.versionId &&
    next.maxSide === previous.maxSide
  )
}

/**
 * A frame is worth the queue when the value moved by a whole step.
 * A source change always is.
 */
function isSignificantTarget(next: PreviewTarget, previous: PreviewTarget | null): boolean {
  if (isNil(previous)) {
    return true
  }

  if (!isSameSource(next, previous)) {
    return true
  }

  if (Math.abs(next.strength - previous.strength) >= MIN_PREVIEW_STEP) {
    return true
  }

  return focusGap(next.focus, previous.focus) >= MIN_PREVIEW_STEP
}

type TimerId = ReturnType<typeof setTimeout>

interface PreviewRendererDeps {
  isKeepPrevious: () => boolean
  isPublish: () => boolean
  setState: (update: (previous: BlurPreviewState) => BlurPreviewState) => void
}

export interface PreviewRenderer {
  setTarget: (target: PreviewTarget) => void
  cancel: () => void
}

/**
 * One render loop for both Blur surfaces, the bar box and the History modal.
 * A live change starts its frame at once, the next frame waits for the throttle
 * window, and the last value gets its own frame once the current one lands.
 */
class BlurPreviewRenderer implements PreviewRenderer {
  private readonly deps: PreviewRendererDeps
  private latest: PreviewTarget | null = null
  private rendered: PreviewTarget | null = null
  private controller: AbortController | null = null
  private throttleTimer: TimerId | null = null
  private versionTimer: TimerId | null = null
  private isVersionPending = false
  private lastStart = Number.NEGATIVE_INFINITY
  private generation = 0

  constructor(deps: PreviewRendererDeps) {
    this.deps = deps
  }

  setTarget(target: PreviewTarget): void {
    const previous = this.latest

    this.latest = target

    if (!isNil(previous) && isSameSource(target, previous)) {
      this.pump()

      return
    }

    this.abortInFlight()
    this.clearThrottle()
    this.rendered = null

    if (isNil(previous)) {
      this.pump()

      return
    }

    this.isVersionPending = true
    this.clearVersion()

    this.versionTimer = setTimeout(() => {
      this.versionTimer = null
      this.isVersionPending = false
      this.pump()
    }, BLUR_PREVIEW_VERSION_DEBOUNCE_MS)
  }

  cancel(): void {
    this.latest = null
    this.rendered = null
    this.isVersionPending = false

    this.clearThrottle()
    this.clearVersion()
    this.abortInFlight()
  }

  private clearThrottle(): void {
    if (isNil(this.throttleTimer)) {
      return
    }

    clearTimeout(this.throttleTimer)
    this.throttleTimer = null
  }

  private clearVersion(): void {
    if (isNil(this.versionTimer)) {
      return
    }

    clearTimeout(this.versionTimer)
    this.versionTimer = null
  }

  private abortInFlight(): void {
    this.generation += 1
    this.controller?.abort()
    this.controller = null
  }

  private pump(): void {
    if (isNil(this.latest) || !isNil(this.controller) || this.isVersionPending) {
      return
    }

    const wait = this.lastStart + BLUR_PREVIEW_THROTTLE_MS - Date.now()

    if (wait > 0) {
      this.clearThrottle()

      this.throttleTimer = setTimeout(() => {
        this.throttleTimer = null
        this.pump()
      }, wait)

      return
    }

    if (!isSignificantTarget(this.latest, this.rendered)) {
      return
    }

    this.start(this.latest)
  }

  private start(target: PreviewTarget): void {
    const cacheKey = blurPreviewCacheKey(target)

    this.rendered = target

    if (!isNil(readPreview(cacheKey))) {
      return
    }

    this.lastStart = Date.now()
    this.generation += 1
    const current = this.generation
    const controller = new AbortController()

    this.controller = controller

    const handleDone = (snapshot: PreviewSnapshot): void => {
      this.deps.setState(() => {
        return { ...snapshot, isRunning: false, error: null }
      })
    }

    const handleFailed = (error: string): void => {
      this.deps.setState((previous) => {
        if (this.deps.isKeepPrevious()) {
          return { ...previous, isRunning: false, error }
        }

        return { image: null, depth: null, focusDepth: null, isRunning: false, error }
      })
    }

    this.deps.setState((previous) => {
      if (this.deps.isKeepPrevious()) {
        return { ...previous, isRunning: true, error: null }
      }

      return { image: null, depth: null, focusDepth: null, isRunning: true, error: null }
    })

    void loadPreview({
      request: previewRequestOf(target),
      signal: controller.signal,
      isCurrent: () => {
        return this.generation === current
      },
      cacheKey,
      isPublish: this.deps.isPublish(),
      onDone: handleDone,
      onFailed: handleFailed,
    }).finally(() => {
      if (this.controller === controller) {
        this.controller = null
      }

      this.pump()
    })
  }
}

export function createPreviewRenderer(deps: PreviewRendererDeps): PreviewRenderer {
  return new BlurPreviewRenderer(deps)
}
