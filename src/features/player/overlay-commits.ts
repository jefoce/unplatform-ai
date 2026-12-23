import { isNil } from 'lodash-es'

import { IS_INLINED_E2E } from '@/core/fast-timing-gate'

interface OverlayCommitStats {
  commits: number
}

interface E2eOverlayWindow extends Window {
  __e2eOverlay?: OverlayCommitStats
}

/**
 * Counts one overlay commit on a stats holder. A null holder does nothing.
 */
export function bumpOverlayCommits(stats: OverlayCommitStats | null): void {
  if (isNil(stats)) {
    return
  }

  stats.commits += 1
}

function overlayCommitStats(): OverlayCommitStats | null {
  if (!IS_INLINED_E2E || typeof window === 'undefined') {
    return null
  }

  const holder = window as E2eOverlayWindow

  holder.__e2eOverlay ??= { commits: 0 }

  return holder.__e2eOverlay
}

/**
 * Counts one player overlay commit for the idle perf case.
 * The counter is a no-op in release.
 */
export function recordOverlayCommit(): void {
  bumpOverlayCommits(overlayCommitStats())
}
