// A page-side wait can legally run 30 s inside one Runtime.evaluate, so the
// per-command deadline needs room to pass that before it calls a command slow.
export const BASE_CDP_TIMEOUT_MS = 60_000

/**
 * Scales a harness deadline by the active CPU throttle rate.
 */
export function scaledDuration(ms, rate) {
  return Math.round(ms * Math.max(1, rate))
}

/**
 * Scales a CDP command timeout by the active CPU throttle rate.
 * An explicit timeout replaces the base and is scaled the same way.
 */
export function cdpTimeoutMs(params) {
  const { baseMs, rate, timeoutMs } = params

  return scaledDuration(timeoutMs ?? baseMs, rate)
}

/**
 * CPU throttle rate from E2E_CPU_THROTTLE, read once per CDP socket.
 * An absent or invalid value keeps the run unthrottled.
 */
export function cpuThrottleRate(raw = process.env.E2E_CPU_THROTTLE) {
  if (raw === undefined || raw.trim() === '') {
    return 1
  }

  const value = Number(raw)

  return Number.isFinite(value) && value > 1 ? value : 1
}

/**
 * Clip rect for Page.captureScreenshot, in CSS pixels at scale 1.
 */
export function clipRect(rect, inset = 0) {
  return {
    x: Math.round(rect.x + inset),
    y: Math.round(rect.y + inset),
    width: Math.max(1, Math.round(rect.width - inset * 2)),
    height: Math.max(1, Math.round(rect.height - inset * 2)),
    scale: 1,
  }
}

/**
 * Capture params for the full viewport, or the given rect when one is passed.
 */
export function captureScreenshotParams(rect) {
  if (rect === undefined || rect === null) {
    return { format: 'png' }
  }

  return { format: 'png', clip: clipRect(rect) }
}
