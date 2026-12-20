/**
 * A frame is dropped when its delta exceeds this times the measured vsync.
 * A perfect 60 Hz run gives p95 16.7 ms, so 1.5 x vsync keeps that healthy.
 */
export const DROP_FACTOR = 1.5

/**
 * More than this share of dropped frames fails outside CI.
 * Healthy scroll and idle runs stay near zero.
 */
export const DROPPED_RATIO_MAX = 0.01

/**
 * A long task over 50 ms blocks every perf case.
 * 50 ms is the Long Tasks API threshold.
 */
export const LONG_TASK_MS = 50

/**
 * Gap between injected busy loops, one 60 Hz frame.
 * E2E_PERF_BUSY_MS spins once per gap to prove the gates turn red.
 */
export const BUSY_GAP_MS = 16

/**
 * Trace stop wait. A slow trace on the CI runners finishes well under 5 s.
 */
export const TRACE_WAIT_MS = 5_000

/**
 * Main-thread p95 budget per perf case at 4x CPU throttle: idle 0.15-0.54,
 * history-scroll 0.52, tool-run up to 23.48, waiting 2.53-2.79 ms (0 long
 * tasks in the 2026-12-20 traces). Limits 6/6/26/6 ms keep margin.
 */
export const MAIN_THREAD_P95_MS = {
  idle: 6,
  'history-scroll': 6,
  'tool-run': 26,
  waiting: 6,
}

/**
 * CI budgets measured from three CI artifacts. Empty until calibrated, so the
 * CI perf job stays report-only.
 */
export const CI_LIMITS = {
  mainThreadP95: {},
  scriptMsPerS: null,
}

/**
 * Idle viewer script budget in ms per second. Measured 0.60-0.72 ms/s across
 * three runs, the sampler overhead removed, so 2 ms/s leaves a real margin.
 */
export const MAX_SCRIPT_MS_PER_S = 2

/**
 * Strict 60 Hz p95 frame budget for the local drag run.
 * A normal vsync interval is about 16.7 ms.
 */
export const STRICT_P95_MS = 17

/**
 * A drag frame over 33 ms (two 60 Hz intervals) counts as dropped.
 */
export const DROPPED_FRAME_MS = 33

/**
 * Allow up to 5 percent dropped drag frames outside CI.
 */
export const DROPPED_FRAME_RATIO = 0.05

/**
 * 2K Natural mask composite median: measured 1266.3 ms (runs 1211.5, 1272.3,
 * 1266.3) on the 2048 px fixture after optimization, down from 3474 ms
 * before; the 2000 ms target leaves 734 ms margin.
 */
export const MASK_NATURAL_MEDIAN_MS = 2000
