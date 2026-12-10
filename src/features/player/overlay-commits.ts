import { isNil } from 'lodash-es'

const IS_E2E_BUILD =
  process.env.NEXT_PUBLIC_E2E_FAST === '1' && process.env.NEXT_PUBLIC_E2E_BUILD === '1'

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
  if (!IS_E2E_BUILD || typeof window === 'undefined') {
    return null
  }

  const holder = window as E2eOverlayWindow

  holder.__e2eOverlay ??= { commits: 0 }

  return holder.__e2eOverlay
}

/**
 * Counts one player overlay commit for the idle perf case.
 * A release build compiles the call away.
 */
export function recordOverlayCommit(): void {
  bumpOverlayCommits(overlayCommitStats())
}
