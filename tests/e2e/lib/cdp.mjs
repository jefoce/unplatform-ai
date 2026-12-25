import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { describeBootState } from './boot-state.mjs'
import {
  BASE_CDP_TIMEOUT_MS,
  captureScreenshotParams,
  cdpTimeoutMs,
  cpuThrottleRate,
  scaledDuration,
} from './cdp-limits.mjs'
import { BASE_CHROME_FLAGS } from './chrome-flags.mjs'
import { chromeStartError } from './chrome-start-error.mjs'
import { checkChromeMajor } from './chrome-version.mjs'
import { collectCspViolation, isIgnoredCspViolation } from './csp-violations.mjs'
import { assertNoExtensionTargets } from './extension-targets.mjs'
import { resolveChrome } from './find-chrome.mjs'
import { isAppOrigin, sessionCookieParams } from './origin.mjs'
import { stalePageTargetIds } from './stale-targets.mjs'

const POLL_MS = 100
const IDLE_QUIET_MS = 500
const NAVIGATION_RETRY_LIMIT = 2
const NAVIGATION_TIMEOUT_MS = 30_000
const ERR_ABORTED = 'net::ERR_ABORTED'
const SLOW_WAIT_FRACTION = 0.5

/** Forces a mouse and hover in headless Chrome, which reports none on Linux CI. */
export const HOVER_MEDIA_FLAGS =
  '--blink-settings=primaryHoverType=2,availableHoverTypes=2,primaryPointerType=4,availablePointerTypes=4'

/** Reports no hover and no pointer, for the no-hover control case. */
export const NO_HOVER_MEDIA_FLAGS =
  '--blink-settings=primaryHoverType=1,availableHoverTypes=1,primaryPointerType=1,availablePointerTypes=1'

const HOVER_QUERIES = [
  '(hover: hover)',
  '(pointer: fine)',
  '(any-hover: hover)',
  '(any-pointer: fine)',
]

/** Temp directory the runner owns. `E2E_TMPDIR` points at one writable parent. */
export const TEMP_BASE =
  process.env.E2E_TMPDIR?.trim() || path.join(os.tmpdir(), 'unplatform-ai-e2e')

// mkdtemp needs this parent. The chrome, demo and session dirs live under it.
await fs.mkdir(TEMP_BASE, { recursive: true })

/**
 * Removes a temp tree with retries, then tolerates a leftover ENOTEMPTY.
 * A child that is still writing must not fail a passing run.
 */
export async function removeTempDir(dir, remove = fs.rm) {
  try {
    await remove(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  } catch (error) {
    if (error?.code !== 'ENOTEMPTY') {
      throw error
    }

    console.warn(`# temp cleanup left ${dir}`)
  }
}

/**
 * Removes leftover Chrome profiles from earlier runs.
 * Read errors are ignored.
 */
export async function clearStaleChromeProfiles() {
  await fs.mkdir(TEMP_BASE, { recursive: true })

  const entries = await fs.readdir(TEMP_BASE).catch(() => [])

  for (const entry of entries) {
    if (entry.startsWith('chrome-')) {
      await removeTempDir(path.join(TEMP_BASE, entry))
    }
  }
}

/**
 * Resolves the browser binary from `CHROME_PATH` or the standard platform paths.
 */
export async function findChrome() {
  return resolveChrome({
    explicit: process.env.CHROME_PATH,
    isFile: (file) => {
      return fs
        .stat(file)
        .then(() => true)
        .catch(() => false)
    },
  })
}

async function readJson(url) {
  const response = await fetch(url)
  return response.json()
}

async function waitForJson(url, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs

  while (Date.now() < deadline) {
    try {
      return await readJson(url)
    } catch {
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }
  }

  throw new Error(message)
}

/** Reads media queries on the page, keyed by query. */
export async function readMediaQueries(driver, queries = HOVER_QUERIES) {
  const entries = await driver.evaluate(
    `(${JSON.stringify(queries)}).map((query) => [query, matchMedia(query).matches])`,
  )

  return Object.fromEntries(entries)
}

function formatMediaQueries(media) {
  return Object.entries(media)
    .map(([query, matches]) => `${query}=${String(matches)}`)
    .join(' ')
}

/** Logs the pointer media features and fails when hover or a fine pointer is missing. */
export async function assertHoverMedia(driver) {
  const media = await readMediaQueries(driver)

  console.log(`# media ${formatMediaQueries(media)}`)

  if (!media['(hover: hover)'] || !media['(pointer: fine)']) {
    throw new Error(
      `Chrome reports no hover or fine pointer (${formatMediaQueries(media)}). Launch Chrome with ${HOVER_MEDIA_FLAGS}.`,
    )
  }
}

export class CdpSocket {
  constructor(socket, sessionId = null) {
    this.socket = socket
    this.sessionId = sessionId
    this.nextId = 0
    this.pending = new Map()
    this.listeners = new Map()
    this.throttleRate = cpuThrottleRate()

    socket.addEventListener('message', (event) => {
      this.handle(JSON.parse(event.data))
    })
  }

  handle(message) {
    if (message.id !== undefined) {
      const entry = this.pending.get(message.id)

      if (entry !== undefined) {
        this.pending.delete(message.id)
        clearTimeout(entry.timer)
        entry.settle(message)
      }

      return
    }

    for (const listener of this.listeners.get(message.method) ?? []) {
      listener(message.params, message.sessionId ?? null)
    }
  }

  on(method, listener) {
    const current = this.listeners.get(method) ?? []
    this.listeners.set(method, [...current, listener])

    return () => {
      this.listeners.set(
        method,
        (this.listeners.get(method) ?? []).filter((entry) => entry !== listener),
      )
    }
  }

  send(method, params = {}, timeoutMs, sessionId = this.sessionId) {
    const id = (this.nextId += 1)
    const effectiveTimeoutMs = cdpTimeoutMs({
      baseMs: BASE_CDP_TIMEOUT_MS,
      rate: this.throttleRate,
      timeoutMs,
    })

    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`CDP timeout: ${method}`))
      }, effectiveTimeoutMs)

      this.pending.set(id, {
        timer,
        settle: (message) => {
          if (message.error !== undefined) {
            reject(new Error(`${method}: ${message.error.message}`))
            return
          }

          resolve(message.result)
        },
      })

      const message = { id, method, params }

      if (sessionId !== null) {
        message.sessionId = sessionId
      }

      this.socket.send(JSON.stringify(message))
    })

    // A case can start a command and await it later, so commands go out at once.
    // The catch keeps a timeout on such an unobserved promise from exiting Node.
    result.catch(() => undefined)

    return result
  }

  close() {
    this.socket.close()
  }
}

function helperScript(isProduction) {
  return `
${isIgnoredCspViolation.toString()}
${collectCspViolation.toString()}
window.__e2e = {
  bySelector(selector) {
    return document.querySelector(selector)
  },
  all(selector) {
    return [...document.querySelectorAll(selector)]
  },
  text(selector) {
    return document.querySelector(selector)?.innerText ?? null
  },
  exists(selector) {
    // An inert element cannot be reached by input, so a hidden duplicate must not count.
    return [...document.querySelectorAll(selector)].some((node) => {
      return node.closest('[inert]') === null
    })
  },
  click(selector) {
    const element = document.querySelector(selector)
    if (element === null) return false
    element.click()
    return true
  },
  clickText(text) {
    const nodes = [...document.querySelectorAll('button, [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"]')]
      .filter((node) => node.innerText.trim() === text || node.getAttribute('aria-label') === text)
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    if (element === undefined) return false
    element.click()
    return true
  },
  clickLabel(label) {
    const nodes = [...document.querySelectorAll('[aria-label="' + label.replaceAll('"', '\\\\"') + '"]')]
    // An inert control is hidden from input, so a duplicate label there must not answer.
    const usable = nodes.filter((node) => {
      return node.closest('[inert]') === null
    })
    const element = usable.find((node) => node.getClientRects().length > 0) ?? usable[0]
    if (element === undefined) return false
    element.click()
    return true
  },
  focus(selector) {
    const element = document.querySelector(selector)
    if (element === null) return false
    element.focus()
    return true
  },
  promptText(selector) {
    // Lexical decorator chips render as their own line in innerText. Collapse the
    // gaps so a prompt reads the same whether the mentions arrived as chips or text.
    const nodes = [...document.querySelectorAll(selector)]
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    return (element?.innerText ?? '').replace(/\\s+/g, ' ').trim()
  },
  rect(selector) {
    // Both studio feeds stay mounted. A hidden feed must never answer a hover or click.
    const nodes = [...document.querySelectorAll(selector)]
    const element = nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0]
    if (element === undefined) return null
    const r = element.getBoundingClientRect()
    return { x: r.x, y: r.y, width: r.width, height: r.height, top: r.top, right: r.right, bottom: r.bottom, left: r.left }
  },
}

window.__cspViolations = []
const IS_PRODUCTION = ${JSON.stringify(isProduction)}
addEventListener('securitypolicyviolation', (event) => {
  const violation = collectCspViolation(event, IS_PRODUCTION)
  if (violation !== null) window.__cspViolations.push(violation)
})
`
}

/**
 * Enables the domains the driver uses and installs the helper script.
 */
async function enablePage(driver, isProduction = true) {
  await driver.send('Page.enable')
  await driver.send('Runtime.enable')
  await driver.send('Network.enable')
  driver.startNetworkTracking()
  await driver.send('Page.addScriptToEvaluateOnNewDocument', {
    source: helperScript(isProduction),
  })
}

/**
 * Compact initiator for a stalled request line.
 * A missing initiator is not a request we can blame.
 */
function initiatorLabel(initiator) {
  if (initiator === undefined || initiator === null) {
    return 'unknown'
  }

  if (typeof initiator.url === 'string' && initiator.url !== '') {
    return `${initiator.type} ${initiator.url}`
  }

  return initiator.type ?? 'unknown'
}

/**
 * ISO start time from the CDP wall clock, with a local fallback.
 */
function startedAtOf(wallTime) {
  const ms = typeof wallTime === 'number' ? wallTime * 1000 : Date.now()

  return new Date(ms).toISOString()
}

/**
 * True when a target URL is an absolute URL on the origin.
 */
function isSameOriginUrl(url, origin) {
  try {
    return isAppOrigin(new URL(url).origin, origin)
  } catch {
    return false
  }
}

/**
 * True when a committed main frame matches the app origin.
 * Subframe commits arrive on the same listener.
 */
function isCommittedFrame(frame, origin) {
  if (frame === undefined || (frame.parentId !== undefined && frame.parentId !== '')) {
    return false
  }

  if (typeof frame.url !== 'string' || frame.url === 'about:blank') {
    return false
  }

  try {
    return new URL(frame.url).origin === origin
  } catch {
    return false
  }
}

function readNavigateResult(result) {
  return {
    frameId: result?.frameId ?? null,
    loaderId: result?.loaderId ?? null,
    errorText: result?.errorText ?? null,
  }
}

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function connectSocket(url) {
  const socket = new WebSocket(url)

  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })

  return socket
}

/**
 * One attached page target with the driver helpers installed on every document.
 */
export class PageDriver {
  /**
   * @param {unknown} cdp
   * @param {string | null} [sessionId]
   */
  constructor(cdp, sessionId = null) {
    this.cdp = cdp
    this.sessionId = sessionId
    this.inflight = new Map()
    this.stalledLoad = null
    this.navigateResult = null
    /** @type {Array<{ url: string, errorText: string | null, targetUrl: string | null }>} */
    this.navigations = []
    this.navigationPath = 'navigate'
    this.isTrackingNetwork = false
    this.loadDiagnosticToken = 0
    /** @type {string | undefined} */
    this.caseId = undefined
    /** @type {Array<{ caseId: string, label: string, ms: number, timeoutMs: number }>} */
    this.slowWaits = []
  }

  static async attach(port) {
    const targets = await readJson(`http://127.0.0.1:${port}/json`)
    const target = targets.find((entry) => entry.type === 'page')

    if (target === undefined) {
      throw new Error('Chrome has no page target')
    }

    let driver

    if (target.webSocketDebuggerUrl === undefined) {
      const version = await readJson(`http://127.0.0.1:${String(port)}/json/version`)
      const browser = new CdpSocket(await connectSocket(version.webSocketDebuggerUrl))
      const attached = await browser.send('Target.attachToTarget', {
        targetId: target.id,
        flatten: true,
      })

      driver = new PageDriver(browser, attached.sessionId)
    } else {
      driver = new PageDriver(new CdpSocket(await connectSocket(target.webSocketDebuggerUrl)))
    }

    driver.targetId = target.id
    driver.port = port

    await enablePage(driver)

    return driver
  }

  on(method, listener) {
    return this.cdp.on(method, (params, sessionId) => {
      // A browser socket carries events from every target, so keep one session.
      if (this.sessionId !== null && sessionId !== this.sessionId) {
        return
      }

      listener(params)
    })
  }

  send(method, params, timeoutMs) {
    return this.cdp.send(method, params, timeoutMs, this.sessionId)
  }

  async setViewport(width, height, deviceScaleFactor = 1) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile: false,
    })
  }

  /**
   * Applies CPU throttling to the attached page session.
   * Launch flags cannot change after the browser started.
   */
  async setCpuThrottling(rate) {
    await this.send('Emulation.setCPUThrottlingRate', { rate })
  }

  async setSessionCookie(token, origin) {
    await this.send('Network.setCookie', sessionCookieParams(token, origin))
  }

  /**
   * Marks the current document, then waits for a new one to finish loading.
   * Page.navigate and Page.reload return before the swap, so a plain
   * readyState check can pass on the old document.
   */
  async waitForFreshDocument(message) {
    const deadline = Date.now() + scaledDuration(NAVIGATION_TIMEOUT_MS, this.cdp.throttleRate)

    while (Date.now() < deadline) {
      let isReady = false

      try {
        isReady = await this.evaluate(
          `window.__e2eNavMarker === undefined && document.readyState === 'complete'`,
        )
      } catch {
        // The execution context disappears while the new document commits.
      }

      if (isReady) {
        return
      }

      await new Promise((resolve) => {
        setTimeout(resolve, POLL_MS)
      })
    }

    throw new Error(`Timed out waiting for ${message}`)
  }

  async navigate(url) {
    await this.evaluate(`window.__e2eNavMarker = true`)
    await this.send('Page.navigate', { url })
    await this.waitForFreshDocument(`load ${url}`)
  }

  /**
   * Commits the app origin, then loads `url`.
   * /api/health never redirects and runs no client JS, so the origin is safe
   * before the app page redirects. An aborted navigation is retried once.
   */
  async navigateForOrigin(url, options = {}) {
    const { loadCheckMs = 10_000, fallbackMs = 5_000, fallback } = options
    const origin = new URL(url).origin
    const healthUrl = `${origin}/api/health`

    this.navigations = []
    await this.waitForHealth(url)
    await this.send('Page.enable')
    await this.send('Network.enable')
    this.startNetworkTracking()

    // The health document is a plain JSON reply, so it commits without redirecting.
    await this.commitNavigation(healthUrl, origin, { fallbackMs, includeFallback: true })

    if (url === healthUrl) {
      this.navigationPath = 'navigate'

      return
    }

    const outcome = await this.commitNavigation(url, origin, {
      fallbackMs,
      includeFallback: typeof fallback === 'function',
    })

    if (outcome === 'committed') {
      this.navigationPath = 'navigate'
      void this.watchDocumentLoad(url, loadCheckMs)

      return
    }

    if (typeof fallback === 'function') {
      // A documented fallback with a real alternative: open a fresh target at
      // the app URL. recreateTargetAt throws if the new document never commits.
      console.warn(`[e2e] navigation commit timeout ${url}, using the target fallback`)
      await fallback()

      return
    }

    throw new Error(`CDP timeout: Page.frameNavigated ${url}`)
  }

  /**
   * Navigates once and waits for a main-frame commit at the origin.
   * ERR_ABORTED is retried once when the target left the origin.
   */
  async commitNavigation(navigateUrl, origin, options = {}) {
    const { fallbackMs = 5_000, includeFallback = false } = options
    let navigateResult = null

    for (let attempt = 0; attempt < NAVIGATION_RETRY_LIMIT; attempt += 1) {
      let off = () => {}
      const committed = new Promise((resolve) => {
        off = this.on('Page.frameNavigated', (event) => {
          if (isCommittedFrame(event?.frame, origin)) {
            resolve(true)
          }
        })
      })

      const result = await this.send('Page.navigate', { url: navigateUrl })
      navigateResult = readNavigateResult(result)
      this.navigateResult = navigateResult

      if (navigateResult.errorText === null) {
        const outcome = await this.awaitCommit(committed, origin, { fallbackMs, includeFallback })

        off()
        this.recordNavigation(navigateUrl, navigateResult, await this.readTargetInfo())

        return outcome
      }

      off()

      const target = await this.readTargetInfo()

      this.recordNavigation(navigateUrl, navigateResult, target)

      if (navigateResult.errorText !== ERR_ABORTED) {
        throw new Error(`Page.navigate ${navigateUrl}: ${navigateResult.errorText}`)
      }

      // A replaced navigation that already landed on the origin is a success.
      if (target !== null && isSameOriginUrl(target.url, origin)) {
        return 'committed'
      }
    }

    throw new Error(`Page.navigate ${navigateUrl}: ${navigateResult?.errorText ?? 'unknown'}`)
  }

  /**
   * Appends one navigation to the failure snapshot and the run log.
   */
  recordNavigation(url, navigateResult, target) {
    const entry = {
      url,
      errorText: navigateResult.errorText,
      targetUrl: target?.url ?? null,
    }

    this.navigations.push(entry)
    console.log(
      `[e2e] navigate ${url} error=${entry.errorText ?? 'none'} target=${entry.targetUrl ?? 'none'}`,
    )
  }

  /**
   * Races the frame event, the origin poll and the fallback timer.
   * Returns committed, timeout or fallback.
   */
  async awaitCommit(committed, origin, options = {}) {
    const { fallbackMs = 5_000, includeFallback = false } = options
    let isAbandoned = false
    const attempts = [
      committed.then(() => 'committed'),
      this.waitForDocumentOrigin(origin, () => isAbandoned).then(
        () => 'committed',
        () => 'timeout',
      ),
    ]

    if (includeFallback) {
      attempts.push(wait(fallbackMs).then(() => 'fallback'))
    }

    const outcome = await Promise.race(attempts)
    isAbandoned = true

    // Not a swallowed wait: the caller decides, and a missing fallback throws.
    if (outcome !== 'committed') {
      console.warn(`[e2e] navigation commit ${outcome} for ${origin}`)
    }

    return outcome
  }

  /**
   * Waits for a committed document at the app origin.
   * Interactive is enough because the load event can be missed on Windows.
   */
  async waitForDocumentOrigin(origin, isAbandoned = () => false) {
    const deadline = Date.now() + scaledDuration(NAVIGATION_TIMEOUT_MS, this.cdp.throttleRate)

    while (Date.now() < deadline && !isAbandoned()) {
      try {
        const isCommitted = await this.evaluate(
          `location.origin === ${JSON.stringify(origin)} && (document.readyState === 'interactive' || document.readyState === 'complete')`,
        )

        if (isCommitted) {
          return
        }
      } catch {
        // The execution context disappears while the new document commits.
      }

      await wait(POLL_MS)
    }

    throw new Error(`Timed out waiting for origin ${origin}`)
  }

  /**
   * Fallback for a target that never commits: open a target at the app URL.
   * The target stays in the same browser context, so cookies stay isolated.
   */
  async recreateTargetAt(appUrl) {
    const origin = new URL(appUrl).origin
    const previousTargetId = this.targetId
    const { targetId } = await this.cdp.send('Target.createTarget', {
      url: appUrl,
      browserContextId: this.browserContextId,
    })
    const { sessionId } = await this.cdp.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    })

    if (previousTargetId !== undefined) {
      await this.cdp
        .send('Target.closeTarget', { targetId: previousTargetId })
        .catch(() => undefined)
    }

    this.targetId = targetId
    this.sessionId = sessionId
    this.navigationPath = 'created-with-url'
    this.navigateResult = null
    this.stalledLoad = null
    this.inflight.clear()

    await enablePage(this)
    await this.waitForDocumentOrigin(origin)

    const hasHelper = await this.evaluate('window.__e2e !== undefined')

    if (!hasHelper) {
      await this.evaluate(helperScript(true))
    }
  }

  /**
   * Snapshot for a failed navigation: the navigate result, target and session.
   * The pending list names the request that stalled the document.
   */
  async describeNavigation() {
    return {
      path: this.navigationPath,
      sessionId: this.sessionId,
      targetId: this.targetId ?? null,
      navigate: this.navigateResult,
      navigations: this.navigations,
      target: await this.readTargetInfo(),
      targets: await this.readTargets(),
      pending: this.pendingRequests(),
      stalledLoad: this.stalledLoad,
    }
  }

  async readTargetInfo() {
    if (this.targetId === undefined) {
      return null
    }

    try {
      const { targetInfo } = await this.cdp.send('Target.getTargetInfo', {
        targetId: this.targetId,
      })

      return {
        type: targetInfo.type,
        url: targetInfo.url,
        attached: targetInfo.attached === true,
      }
    } catch {
      return null
    }
  }

  async readTargets() {
    try {
      const { targetInfos } = await this.cdp.send('Target.getTargets')

      return targetInfos.map((info) => {
        return { type: info.type, url: info.url, attached: info.attached === true }
      })
    } catch {
      return []
    }
  }

  startNetworkTracking() {
    if (this.isTrackingNetwork) {
      return
    }

    this.isTrackingNetwork = true
    this.on('Network.requestWillBeSent', (event) => {
      this.inflight.set(event.requestId, {
        url: event.request.url,
        type: event.type,
        initiator: initiatorLabel(event.initiator),
        startedAt: startedAtOf(event.wallTime),
      })
    })
    this.on('Network.loadingFinished', (event) => {
      this.inflight.delete(event.requestId)
    })
    this.on('Network.loadingFailed', (event) => {
      this.inflight.delete(event.requestId)
    })
  }

  /**
   * In-flight requests at call time, oldest first.
   */
  pendingRequests() {
    return [...this.inflight.values()].sort((left, right) => {
      return left.startedAt.localeCompare(right.startedAt)
    })
  }

  /**
   * Waits out the load budget and records the pending requests when it stalls.
   * The record feeds the FAIL line and the failure dump. Diagnostic only: the
   * waits that gate a case reject a stalled document themselves, so this never
   * turns a timeout into a pass.
   */
  async watchDocumentLoad(url, timeoutMs) {
    if (timeoutMs <= 0) {
      return
    }

    this.loadDiagnosticToken += 1
    const token = this.loadDiagnosticToken

    await new Promise((resolve) => {
      setTimeout(resolve, timeoutMs)
    })

    if (token !== this.loadDiagnosticToken) {
      return
    }

    try {
      const readyState = await this.evaluate('document.readyState')

      if (readyState === 'complete') {
        return
      }

      this.stalledLoad = {
        url,
        readyState,
        pending: this.pendingRequests(),
      }
      console.warn(
        `[e2e] load stalled ${url} readyState=${String(readyState)} pending=${String(this.stalledLoad.pending.length)}`,
      )
    } catch {
      // The execution context is gone, so there is nothing left to diagnose.
    }
  }

  async waitForHealth(url) {
    const origin = new URL(url).origin
    const deadline = Date.now() + 30_000

    while (Date.now() < deadline) {
      try {
        const response = await fetch(`${origin}/api/health`)

        if (response.ok) {
          return
        }
      } catch {
        // The server is not listening yet.
      }

      await new Promise((resolve) => {
        setTimeout(resolve, POLL_MS)
      })
    }

    throw new Error(`CDP timeout: /api/health ${origin}`)
  }

  async evaluate(source, timeoutMs) {
    const result = await this.send(
      'Runtime.evaluate',
      {
        expression: source,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      },
      timeoutMs,
    )

    if (result.exceptionDetails !== undefined) {
      const details = result.exceptionDetails
      throw new Error(details.exception?.description ?? details.text ?? 'evaluate failed')
    }

    return result.result.value
  }

  /**
   * Keeps a wait that used most of its budget on the current case, and logs it.
   * A wait without a case id (reset, navigation) stays out of the report.
   */
  recordSlowWait(label, ms, timeoutMs) {
    if (this.caseId === undefined || ms <= timeoutMs * SLOW_WAIT_FRACTION) {
      return
    }

    this.slowWaits.push({ caseId: this.caseId, label, ms, timeoutMs })
    console.log(`[e2e] slow wait ${this.caseId} ${label} ${String(ms)}/${String(timeoutMs)}ms`)
  }

  async waitFor(source, timeoutMs, message) {
    const started = Date.now()
    const deadline = started + timeoutMs

    while (Date.now() < deadline) {
      let value

      try {
        value = await this.evaluate(source)
      } catch (error) {
        // A reload swaps the execution context, so the first evaluate can lose its target.
        if (!String(error).includes('Inspected target navigated or closed')) {
          throw error
        }
      }

      if (value) {
        this.recordSlowWait(message, Date.now() - started, timeoutMs)

        return value
      }

      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }

    this.recordSlowWait(message, Date.now() - started, timeoutMs)

    throw new Error(`Timed out waiting for ${message} | ${await describeBootState(this)}`)
  }

  /**
   * Waits until no request has been in flight for `IDLE_QUIET_MS`.
   */
  async waitForIdle(timeoutMs = 15_000) {
    const startedAt = Date.now()
    let pending = 0
    let activity = startedAt

    const started = () => {
      pending += 1
      activity = Date.now()
    }

    const finished = () => {
      pending = Math.max(0, pending - 1)
      activity = Date.now()
    }

    const offStarted = this.on('Network.requestWillBeSent', started)
    const offFinished = this.on('Network.loadingFinished', finished)
    const offFailed = this.on('Network.loadingFailed', finished)

    try {
      const deadline = startedAt + timeoutMs

      while (Date.now() < deadline) {
        if (pending === 0 && Date.now() - activity >= IDLE_QUIET_MS) {
          this.recordSlowWait('network idle', Date.now() - startedAt, timeoutMs)

          return
        }

        await new Promise((resolve) => setTimeout(resolve, POLL_MS))
      }

      this.recordSlowWait('network idle', Date.now() - startedAt, timeoutMs)

      throw new Error('Timed out waiting for network idle')
    } finally {
      offStarted()
      offFinished()
      offFailed()
    }
  }

  async click(selector) {
    const clicked = await this.evaluate(
      `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (el === null) return false; el.click(); return true })()`,
    )

    if (!clicked) {
      throw new Error(`No element to click: ${selector} | ${await describeBootState(this)}`)
    }
  }

  async clickText(text) {
    const clicked = await this.evaluate(`window.__e2e.clickText(${JSON.stringify(text)})`)

    if (!clicked) {
      throw new Error(`No button with text: ${text} | ${await describeBootState(this)}`)
    }
  }

  async clickLabel(label) {
    const clicked = await this.evaluate(`window.__e2e.clickLabel(${JSON.stringify(label)})`)

    if (!clicked) {
      throw new Error(`No control labelled: ${label} | ${await describeBootState(this)}`)
    }
  }

  async focus(selector) {
    const focused = await this.evaluate(`window.__e2e.focus(${JSON.stringify(selector)})`)

    if (!focused) {
      throw new Error(`No element to focus: ${selector} | ${await describeBootState(this)}`)
    }
  }

  async type(text) {
    await this.send('Input.insertText', { text })
  }

  async typeInto(selector, text) {
    await this.focus(selector)
    await this.type(text)
  }

  async pressKey(key, code = key, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers })
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers })
  }

  async hover(selector) {
    const rect = await this.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

    if (rect === null) {
      throw new Error(`No element to hover: ${selector} | ${await describeBootState(this)}`)
    }

    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2

    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  }

  async mouseClick(selector) {
    const rect = await this.evaluate(`window.__e2e.rect(${JSON.stringify(selector)})`)

    if (rect === null) {
      throw new Error(`No element to click: ${selector} | ${await describeBootState(this)}`)
    }

    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2

    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
    await this.send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x,
      y,
      button: 'left',
      clickCount: 1,
    })
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x,
      y,
      button: 'left',
      clickCount: 1,
    })
  }

  async reload() {
    await this.evaluate(`window.__e2eNavMarker = true`)
    await this.send('Page.reload', { ignoreCache: true })
    await this.waitForFreshDocument('reload')
  }

  /**
   * Saves a viewport screenshot under the e2e temp directory, clipped to rect when given.
   */
  async captureScreenshot(name, rect) {
    const shot = await this.send('Page.captureScreenshot', captureScreenshotParams(rect))
    const file = path.join(TEMP_BASE, `${name}.png`)

    await fs.writeFile(file, Buffer.from(shot.data, 'base64'))

    return file
  }

  async close() {
    this.cdp.close()
  }
}

/**
 * Creates an isolated browser context with one page and attaches a driver to it.
 * Shards in the same browser keep separate cookies, so clearing one does not
 * log the others out.
 */
export async function openIsolatedPage(port, appUrl) {
  const version = await readJson(`http://127.0.0.1:${String(port)}/json/version`)

  checkChromeMajor(version.Browser)

  const browser = new CdpSocket(await connectSocket(version.webSocketDebuggerUrl))
  const { browserContextId } = await browser.send('Target.createBrowserContext', {})
  const { targetId } = await browser.send('Target.createTarget', {
    url: 'about:blank',
    browserContextId,
  })
  const { sessionId } = await browser.send('Target.attachToTarget', {
    targetId,
    flatten: true,
  })
  const driver = new PageDriver(browser, sessionId)

  driver.targetId = targetId
  driver.port = port
  driver.browserContextId = browserContextId

  await enablePage(driver)
  await driver.navigateForOrigin(appUrl, {
    fallback: async () => {
      await driver.recreateTargetAt(appUrl)
    },
  })

  if (driver.navigationPath !== 'navigate') {
    console.warn(`[e2e] navigation fallback ${driver.navigationPath} ${appUrl}`)
  }

  return { browser, browserContextId, driver, targetId: driver.targetId }
}

async function closeIsolatedPage(page) {
  await page.browser
    .send('Target.disposeBrowserContext', { browserContextId: page.browserContextId })
    .catch(() => undefined)
  page.browser.close()
}

/**
 * Closes page targets and contexts left by earlier attached runs.
 * The first default-context page stays as the current/app target.
 */
export async function clearStaleAttachedPages(port) {
  const version = await readJson(`http://127.0.0.1:${String(port)}/json/version`)
  checkChromeMajor(version.Browser)
  const browser = new CdpSocket(await connectSocket(version.webSocketDebuggerUrl))

  try {
    const { targetInfos } = await browser.send('Target.getTargets')
    const { browserContextIds, defaultBrowserContextId } = await browser.send(
      'Target.getBrowserContexts',
    )
    const isDefaultContext = (target) => {
      return (
        target.browserContextId === undefined || target.browserContextId === defaultBrowserContextId
      )
    }
    const defaultPage = targetInfos.find((target) => {
      return target.type === 'page' && isDefaultContext(target)
    })
    const current = defaultPage ?? targetInfos.find((target) => target.type === 'page')
    const stale = stalePageTargetIds(targetInfos, current?.targetId ?? null)

    for (const browserContextId of browserContextIds) {
      if (browserContextId === current?.browserContextId) {
        continue
      }

      await browser
        .send('Target.disposeBrowserContext', { browserContextId })
        .catch(() => undefined)
    }

    for (const targetId of stale) {
      const target = targetInfos.find((entry) => entry.targetId === targetId)

      if (target === undefined || !isDefaultContext(target)) {
        continue
      }

      await browser.send('Target.closeTarget', { targetId }).catch(() => undefined)
    }

    return stale.length
  } finally {
    browser.close()
  }
}

/**
 * Grants clipboard read and write for the page origin in its browser context.
 */
export async function grantClipboardPermissions(driver, origin) {
  await driver.send('Page.bringToFront')
  await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })

  const scope = { origin }

  if (driver.browserContextId !== undefined) {
    scope.browserContextId = driver.browserContextId
  }

  await driver.cdp.send('Browser.grantPermissions', {
    ...scope,
    permissions: ['clipboardReadWrite', 'clipboardSanitizedWrite'],
  })

  for (const name of ['clipboard-read', 'clipboard-write']) {
    await driver.cdp.send('Browser.setPermission', {
      ...scope,
      permission: { name },
      setting: 'granted',
    })
  }
}

/**
 * Launches Chrome, or attaches to the running browser named by `E2E_CDP_PORT`.
 * Attached shards get their own isolated page target, never a second browser.
 */
export async function startBrowser(width, height, options = {}) {
  const {
    mediaFlags = HOVER_MEDIA_FLAGS,
    chromeFlags = BASE_CHROME_FLAGS,
    forceLaunch = false,
    appUrl,
  } = options
  const attachedPort = process.env.E2E_CDP_PORT?.trim()

  if (!forceLaunch && attachedPort !== undefined && attachedPort !== '') {
    const port = Number(attachedPort)
    const page = await openIsolatedPage(port, appUrl)
    const driver = page.driver

    assertNoExtensionTargets(await readJson(`http://127.0.0.1:${String(port)}/json/list`))

    await driver.setViewport(width, height)
    // The harness tab is hidden, so painted text reads as empty without emulation.
    await driver.send('Emulation.setFocusEmulationEnabled', { enabled: true })

    return { driver, process: null, attached: true, port, page }
  }

  const binary = await findChrome()
  const port = await freePort()
  const profile = await fs.mkdtemp(path.join(TEMP_BASE, 'chrome-'))
  const args = [
    ...chromeFlags,
    mediaFlags,
    `--remote-debugging-port=${String(port)}`,
    `--user-data-dir=${profile}`,
    `--window-size=${String(width)},${String(height)}`,
    'about:blank',
  ]
  const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] })

  let stderr = ''

  child.stderr.on('data', (chunk) => {
    stderr += String(chunk)
  })

  // Reject as soon as the browser exits, instead of waiting out the poll.
  const exited = new Promise((_, reject) => {
    child.once('exit', () => {
      reject(new Error(chromeStartError({ exitCode: child.exitCode, stderr })))
    })
  })

  let version

  try {
    version = await Promise.race([
      waitForJson(`http://127.0.0.1:${String(port)}/json/version`, 20_000, 'Chrome did not start'),
      exited,
    ])
  } catch (error) {
    throw new Error(chromeStartError({ exitCode: child.exitCode, stderr }), { cause: error })
  }

  checkChromeMajor(version.Browser)

  assertNoExtensionTargets(await readJson(`http://127.0.0.1:${String(port)}/json/list`))

  const driver = await PageDriver.attach(port)
  await driver.setViewport(width, height)

  if (appUrl !== undefined) {
    await driver.navigateForOrigin(appUrl)
  }

  return { driver, process: child, attached: false, port, profile }
}

export async function stopBrowser(browser) {
  if (browser.attached) {
    await closeIsolatedPage(browser.page)
    return
  }

  try {
    const version = await readJson(`http://127.0.0.1:${String(browser.port)}/json/version`)
    const socket = new WebSocket(version.webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true })
      socket.addEventListener('error', reject, { once: true })
    })
    const cdp = new CdpSocket(socket)
    await cdp.send('Browser.close').catch(() => undefined)
  } catch {
    // The browser is already gone.
  }

  await browser.driver.close()
  browser.process?.kill('SIGTERM')

  if (browser.profile !== undefined) {
    await fs.rm(browser.profile, { recursive: true, force: true }).catch(() => undefined)
  }
}

/** Ports this process already handed to a shard. */
const reservedPorts = new Set()

/** Free loopback port for the app or the browser, unique inside this run. */
export async function freePort() {
  const net = await import('node:net')

  for (let attempt = 0; attempt < 20; attempt += 1) {
    const server = net.createServer()

    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })

    const port = server.address().port

    await new Promise((resolve) => server.close(resolve))

    if (!reservedPorts.has(port)) {
      reservedPorts.add(port)

      return port
    }
  }

  throw new Error('No unused loopback port for the e2e shard')
}
