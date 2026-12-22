import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { acquireE2eLock, E2E_LOCK_GIVE_UP_MS } from '../../scripts/lib/e2e-lock.mjs'
import {
  assertHoverMedia,
  clearStaleAttachedPages,
  clearStaleChromeProfiles,
  findChrome,
  removeTempDir,
  startBrowser,
  stopBrowser,
  TEMP_BASE,
} from './lib/cdp.mjs'
import { describeBootState, formatBootState, probeBootState } from './lib/boot-state.mjs'
import { isKeychainRealFile, normalizeCasePath } from './lib/case-path.mjs'
import { CHANGED_EMPTY_WARNING, changedRefFromArgs, pickChangedBase } from './lib/changed.mjs'
import { exitCodeFor } from './lib/exit-code.mjs'
import { formatFailureDiagnostics } from './lib/failure-report.mjs'
import { selectChangedFiles } from './lib/globs.mjs'
import { isAppOrigin } from './lib/origin.mjs'
import { renderPerfSummary } from './lib/perf-metrics.mjs'
import { retryLogLine, retrySummaryLine } from './lib/retry-log.mjs'
import {
  buildApp,
  seedFailedImage,
  seedImage,
  seedVideo,
  settleGenerations,
  startServer,
} from './lib/server.mjs'
import {
  matchesCaseFilters,
  parseCaseFilters,
  parsePart,
  parseRepeat,
  selectSoloForPart,
} from './lib/selection.mjs'
import {
  mergeTimings,
  parseTimings,
  planShards,
  selectPartEntries,
  timingsByFile,
} from './lib/shards.mjs'
import { STORAGE_KEY_LIST, STORAGE_KEYS } from './lib/storage-keys.mjs'
import { isTracingCase } from './lib/trace-lock.mjs'
import { selectRunWidths } from './lib/widths.mjs'

const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..')
const CASE_GLOB = 'tests/e2e/cases/**/*.mjs'
const TIMINGS_FILE = path.join(REPO_ROOT, 'tests/e2e', '.timings.json')
const BASELINE_TIMINGS_FILE = path.join(REPO_ROOT, 'tests/e2e', 'timings.json')
const DEFAULT_WIDTHS = [1440]
const FULL_WIDTHS = [1440, 2560]
const DEFAULT_SHARDS = 3
const HEIGHT = 900
const OUTBOUND_MARKER = '[e2e-outbound] blocked'
const CASE_RETRY_MS = 2_000
const FAILURE_DIR = path.join(TEMP_BASE, 'e2e-failures')
const FAILURE_HTML_BYTES = 2 * 1024 * 1024
const FAILURE_CONSOLE_LINES = 200
const FAILURE_CONSOLE_BUFFER = 400
const RSS_SAMPLE_MS = 1_000
const RSS_TRACE = process.env.E2E_RSS_TRACE?.trim() === '1'

// The suite order is stable across runs. Files missing here run last, in name order.
const CASE_FILE_ORDER = [
  'tests/e2e/cases/alpha-checker.mjs',
  'tests/e2e/cases/alpha-surfaces.mjs',
  'tests/e2e/cases/image-first.mjs',
  'tests/e2e/cases/image-reload.mjs',
  'tests/e2e/cases/landmarks.mjs',
  'tests/e2e/cases/blur-background.mjs',
  'tests/e2e/cases/card-actions.mjs',
  'tests/e2e/cases/clipboard-copy.mjs',
  'tests/e2e/cases/clean-up.mjs',
  'tests/e2e/cases/app-closed.mjs',
  'tests/e2e/cases/control-heights.mjs',
  'tests/e2e/cases/toolbar-align.mjs',
  'tests/e2e/cases/centering.mjs',
  'tests/e2e/cases/csp.mjs',
  'tests/e2e/cases/credits.mjs',
  'tests/e2e/cases/custom.mjs',
  'tests/e2e/cases/custom-health.mjs',
  'tests/e2e/cases/details.mjs',
  'tests/e2e/cases/edit-stack.mjs',
  'tests/e2e/cases/entry-points.mjs',
  'tests/e2e/cases/feed.mjs',
  'tests/e2e/cases/folder-tile.mjs',
  'tests/e2e/cases/like.mjs',
  'tests/e2e/cases/matting.mjs',
  'tests/e2e/cases/mask.mjs',
  'tests/e2e/cases/mask-guide.mjs',
  'tests/e2e/cases/mask-highlight.mjs',
  'tests/e2e/cases/mask-zoom.mjs',
  'tests/e2e/cases/mask-stage-fit.mjs',
  'tests/e2e/cases/mask-mode.mjs',
  'tests/e2e/cases/mask-blending.mjs',
  'tests/e2e/cases/mask-model-switch.mjs',
  'tests/e2e/cases/mask-ref-lists.mjs',
  'tests/e2e/cases/mask-reuse.mjs',
  'tests/e2e/cases/failure.mjs',
  'tests/e2e/cases/paid-job.mjs',
  'tests/e2e/cases/selection.mjs',
  'tests/e2e/cases/session.mjs',
  'tests/e2e/cases/settings.mjs',
  'tests/e2e/cases/smooth-motion.mjs',
  'tests/e2e/cases/status.mjs',
  'tests/e2e/cases/pending-effect-budget.mjs',
  'tests/e2e/cases/upscale.mjs',
  'tests/e2e/cases/video-tools.mjs',
  'tests/e2e/cases/viewer.mjs',
  'tests/e2e/cases/references.mjs',
  'tests/e2e/cases/restore.mjs',
  'tests/e2e/cases/persistence.mjs',
  'tests/e2e/cases/prompt.mjs',
  'tests/e2e/cases/layout.mjs',
  'tests/e2e/cases/menu.mjs',
  'tests/e2e/cases/missing-image.mjs',
  'tests/e2e/cases/models.mjs',
  'tests/e2e/cases/motion.mjs',
  'tests/e2e/cases/panel-tabs.mjs',
  'tests/e2e/cases/picker-tile.mjs',
  'tests/e2e/cases/glass.mjs',
  'tests/e2e/cases/glass-radius.mjs',
  'tests/e2e/cases/glass-shots.mjs',
  'tests/e2e/cases/liquid-generate.mjs',
  'tests/e2e/cases/color-audit.mjs',
  'tests/e2e/cases/skeleton.mjs',
]

let outbound = 0

function parseList(value) {
  if (value === undefined) {
    return null
  }

  return value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '')
}

function argValue(prefix) {
  const found = process.argv.find((arg) => arg.startsWith(prefix))
  return found?.slice(prefix.length)
}

const requestedWidths = parseList(argValue('--width='))
const requestedHeight = argValue('--height=')
const caseFilters = parseCaseFilters(argValue('--case='))
const repeatCount = parseRepeat(argValue('--repeat='))
const part = parsePart(argValue('--part='))
const isPerfSuite = argValue('--suite=') === 'perf'
const runWidths = requestedWidths === null ? FULL_WIDTHS : requestedWidths.map(Number)
const height = requestedHeight === undefined ? HEIGHT : Number(requestedHeight)

/**
 * Perf cases trace the whole browser and run on their own suite.
 * Every other case belongs to the default run.
 */
function isPerfCase(entry) {
  return entry.name.startsWith('perf/') || entry.name === 'cpu/idle'
}

function isCaseList(value) {
  return (
    Array.isArray(value) &&
    value.every((entry) => {
      return typeof entry?.run === 'function'
    })
  )
}

/**
 * Loads every case file in the stable suite order.
 */
async function loadCases() {
  const files = []

  for await (const relative of fs.glob(CASE_GLOB, { cwd: REPO_ROOT })) {
    files.push(normalizeCasePath(relative))
  }

  const order = new Map(
    CASE_FILE_ORDER.map((file, index) => {
      return [file, index]
    }),
  )

  files.sort((left, right) => {
    const leftIndex = order.get(left)
    const rightIndex = order.get(right)

    if (leftIndex === undefined && rightIndex === undefined) {
      return left.localeCompare(right)
    }

    if (leftIndex === undefined) {
      return 1
    }

    if (rightIndex === undefined) {
      return -1
    }

    return leftIndex - rightIndex
  })

  const cases = []

  for (const file of files) {
    const fileModule = await import(pathToFileURL(path.join(REPO_ROOT, file)).href)
    const entries = Object.values(fileModule).find(isCaseList)

    if (entries === undefined) {
      throw new Error(`No case list in ${file}`)
    }

    const widths = Array.isArray(fileModule.widths) ? fileModule.widths : DEFAULT_WIDTHS
    const globs = Array.isArray(fileModule.globs) ? fileModule.globs : []

    for (const entry of entries) {
      if (entry.allowsOutbound === true && !isKeychainRealFile(file)) {
        throw new Error(`Only keychain-real cases may allow outbound calls: ${entry.name}`)
      }

      cases.push({ ...entry, file, widths, globs })
    }
  }

  return cases
}

function gitOutput(args) {
  try {
    return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim()
  } catch {
    return ''
  }
}

function resolveChangedBase() {
  return pickChangedBase({
    envBase: process.env.E2E_CHANGED_BASE,
    mergeBase: gitOutput(['merge-base', 'HEAD', 'origin/releases']),
  })
}

function gitChangedPaths(ref) {
  const output = execFileSync('git', ['diff', '--name-only', ref], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })

  return output
    .split('\n')
    .map((line) => {
      return line.trim()
    })
    .filter((line) => {
      return line !== ''
    })
}

function filterChangedCases(cases, ref) {
  const files = [
    ...new Map(
      cases.map((entry) => {
        return [entry.file, { file: entry.file, globs: entry.globs }]
      }),
    ).values(),
  ]
  const selected = new Set(
    selectChangedFiles(files, gitChangedPaths(ref)).map((entry) => {
      return entry.file
    }),
  )

  return cases.filter((entry) => {
    return selected.has(entry.file)
  })
}

function fixtureLoader(name, server, width) {
  const suffix = String(width)

  const loaders = {
    savedImage: () => seedImage(server, `e2e saved image ${suffix}`),
    savedVideo: () => seedVideo(server, `e2e saved video ${suffix}`, { resolution: '480p' }),
    failedImage: () => seedFailedImage(server, `e2e failed image ${suffix}`),
    refCardImage: () => seedImage(server, `e2e ref card ${suffix}`),
    refViewerImage: () => seedImage(server, `e2e ref viewer ${suffix}`),
    refPickerImage: () => seedImage(server, `e2e ref picker ${suffix}`),
    selectionSavedImage: () => seedImage(server, `e2e selection saved ${suffix}`),
    selectionFailedImage: () => seedFailedImage(server, `e2e selection failed ${suffix}`),
    layoutSquare: () => seedImage(server, `e2e layout square ${suffix}`, { aspectRatio: '1:1' }),
    layoutWide: () => seedImage(server, `e2e layout wide ${suffix}`, { aspectRatio: '16:9' }),
    layoutTall: () => seedImage(server, `e2e layout tall ${suffix}`, { aspectRatio: '9:16' }),
  }
  const loader = loaders[name]

  if (loader === undefined) {
    throw new Error(`Unknown fixture: ${name}`)
  }

  return loader
}

function makeContext(params) {
  const { browser, server, width, height } = params
  const cache = new Map()
  const context = {
    driver: browser.driver,
    server,
    width,
    height,
    setServer(next) {
      context.server = next
      cache.clear()
    },
    fixture(name) {
      if (!cache.has(name)) {
        cache.set(name, fixtureLoader(name, context.server, width)())
      }

      return cache.get(name)
    },
  }

  return context
}

function outboundBlocked(logs) {
  return logs.join('').match(/\[e2e-outbound\] blocked \S+/g) ?? []
}

/**
 * Clears the image draft so a heavy mask or model does not carry into the next case.
 */
async function clearImageDraft(driver) {
  try {
    await driver.evaluate(`localStorage.removeItem('unplatform-ai:image-draft')`)
  } catch {
    // The page may already be gone.
  }
}

const RESET_QUERY = '?tab=image'
const OVERLAYS = '[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]'
const OVERLAY_PRESENT = `document.querySelector(${JSON.stringify(OVERLAYS)}) !== null`
const RESET_READY = `(() => {
  if (!window.__e2e.exists('[data-landmark="feed-scroll"]')) return false
  return !window.__e2e.exists('[data-landmark="feed-scroll"] .animate-pulse')
})()`
const RESET_WAIT_MS = 30_000
const SEED_WAIT_MS = 5_000
const SEED_POLL_MS = 250

function resetUrl(server) {
  return `${server.baseUrl}/${RESET_QUERY}`
}

/**
 * Polls the image record route until the seed answers.
 * A record pushed off the first history page still counts as present.
 */
async function waitForSeedRecord(server, recordId) {
  const deadline = Date.now() + SEED_WAIT_MS

  while (Date.now() < deadline) {
    try {
      await server.api(`/api/images/${recordId}`)
      return
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, SEED_POLL_MS)
      })
    }
  }

  throw new Error(`The seed record ${recordId} is missing`)
}

async function clearResetKeys(driver) {
  const removed = await driver.evaluate(`(() => {
    let removed = 0
    for (const key of ${JSON.stringify(STORAGE_KEY_LIST)}) {
      if (localStorage.getItem(key) !== null) {
        localStorage.removeItem(key)
        removed += 1
      }
    }
    return removed
  })()`)

  await driver.evaluate(
    `localStorage.setItem(${JSON.stringify(STORAGE_KEYS.settingsPrompted)}, 'true')`,
  )

  return removed
}

/**
 * Parks the pointer so a stale hover cannot tint the next case.
 */
async function resetPointer(driver) {
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 })
}

/**
 * Loads the history image feed with the view and draft keys cleared.
 * Throws when a needed seed record is gone, which means a previous case leaked state.
 */
async function resetPage(params) {
  const { driver, server, seed, needsSeed, previousName, width, height } = params
  const url = resetUrl(server)
  const reset = new URL(url)
  const resetPath = `${reset.pathname}${reset.search}`
  const origin = await driver.evaluate('location.origin').catch(() => null)
  const hasOverlay = await driver.evaluate(OVERLAY_PRESENT).catch(() => true)
  const isSameOrigin = origin === reset.origin

  await driver.setSessionCookie(server.token, reset.origin)

  // Reach the shard origin before clearing, so the keys belong to this server.
  if (!isSameOrigin) {
    await driver.navigate(url)
  }

  // Navigation clears overlays. Escape would dismiss the keychain prompt as not-now.
  const removedKeys = await clearResetKeys(driver)
  const currentPath = await driver.evaluate('location.pathname + location.search').catch(() => null)
  const isIdle = isSameOrigin && currentPath === resetPath && !hasOverlay && removedKeys === 0

  if (!isIdle) {
    await driver.navigate(url)
    await driver.waitFor(RESET_READY, RESET_WAIT_MS, 'the history feed reset')
  }

  // A shot case may leave a DPR 2 device-metrics override behind.
  await driver.setViewport(width, height)
  await resetPointer(driver)

  if (!needsSeed) {
    return
  }

  try {
    await waitForSeedRecord(server, seed.recordId)
  } catch (error) {
    throw new Error(
      `shard state broken: seed tile missing (previous case: ${String(previousName ?? 'none')})`,
      { cause: error },
    )
  }
}

function printRow(row) {
  const result = row.isPass ? 'PASS' : 'FAIL'
  const prefix = `[${String(row.width)} s${String(row.shard)}]`.padEnd(12)
  const name = row.name.padEnd(46)
  const time = `${String(row.ms)}ms`.padEnd(8)
  const reason = row.error === undefined ? '' : ` ${row.error.split('\n')[0]}`

  console.log(`${prefix}${name} ${result.padEnd(5)} ${time}${reason}`)
}

function printPlan(params) {
  const { width, shards } = params

  console.log(`# plan ${String(width)} ${String(shards.length)} shards`)

  for (const shard of shards) {
    const files = new Set(
      shard.entries.map((entry) => {
        return entry.file
      }),
    )

    console.log(
      `# plan ${String(width)} s${String(shard.index + 1)} ${String(files.size)} files ${String(shard.entries.length)} cases ${String(shard.ms)}ms`,
    )
  }
}

/**
 * Prints the ten slowest cases and the summed case ms per width.
 */
function printSlowest(rows) {
  const slowest = [...rows].sort((left, right) => {
    return right.ms - left.ms
  })

  console.log('\n# slowest cases')

  for (const row of slowest.slice(0, 10)) {
    console.log(`${String(row.ms)}ms  ${String(row.width)}  ${row.name}`)
  }

  const widths = [
    ...new Set(
      rows.map((row) => {
        return row.width
      }),
    ),
  ].sort((left, right) => {
    return left - right
  })

  for (const width of widths) {
    const total = rows.reduce((sum, row) => {
      return row.width === width ? sum + row.ms : sum
    }, 0)

    console.log(`# total ${String(width)} ${String(total)}ms`)
  }
}

/**
 * Prints the ten waits that came closest to their own timeout.
 */
function printSlowWaits(rows) {
  const waits = rows.flatMap((row) => {
    return row.slowWaits ?? []
  })

  if (waits.length === 0) {
    console.log('\n# slow waits none over 50% of timeout')

    return
  }

  const slowest = [...waits].sort((left, right) => {
    return right.ms / right.timeoutMs - left.ms / left.timeoutMs
  })

  console.log('\n# slow waits')

  for (const wait of slowest.slice(0, 10)) {
    const pct = Math.round((wait.ms / wait.timeoutMs) * 100)

    console.log(
      `${String(wait.ms)}/${String(wait.timeoutMs)}ms (${String(pct)}%) ${wait.caseId} ${wait.label}`,
    )
  }
}

async function cleanupStorage(server) {
  const resolved = path.resolve(server.storageRoot)
  const relative = path.relative(path.resolve(TEMP_BASE), resolved)

  if (
    process.env.E2E_KEEP_TMP?.trim() === '1' ||
    relative.startsWith('..') ||
    path.isAbsolute(relative)
  ) {
    return
  }

  await removeTempDir(resolved)
}

function isSameEnv(left, right) {
  const names = Object.keys(left)

  return (
    names.length === Object.keys(right).length &&
    names.every((name) => {
      return left[name] === right[name]
    })
  )
}

function failureDirectory(params) {
  const { name, width, attempt } = params
  const slug = name
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '')

  return path.join(FAILURE_DIR, `${slug}-${String(width)}-${String(attempt)}`)
}

function formatConsoleArg(arg) {
  if (typeof arg.value === 'string') {
    return arg.value
  }

  if (arg.value !== undefined) {
    return JSON.stringify(arg.value)
  }

  if (typeof arg.unserializableValue === 'string') {
    return arg.unserializableValue
  }

  if (typeof arg.description === 'string') {
    return arg.description
  }

  return typeof arg.type === 'string' ? arg.type : ''
}

/**
 * Keeps the last console and exception lines for a failure dump.
 */
function attachConsole(driver) {
  const lines = []

  const add = (line) => {
    lines.push(line)

    if (lines.length > FAILURE_CONSOLE_BUFFER) {
      lines.shift()
    }
  }

  const offConsole = driver.on('Runtime.consoleAPICalled', (params) => {
    const args = (params.args ?? []).map(formatConsoleArg).join(' ')
    add(`${String(params.type ?? 'log')}: ${args}`)
  })

  const offException = driver.on('Runtime.exceptionThrown', (params) => {
    const details = params.exceptionDetails ?? {}
    const text = details.exception?.description ?? details.text ?? 'unknown exception'
    add(`exception: ${String(text)}`)
  })

  return {
    lines,
    clear() {
      lines.length = 0
    },
    stop() {
      offConsole()
      offException()
    },
  }
}

async function writeFailureFile(file, read) {
  try {
    const value = await read()

    if (value === null) {
      return
    }

    await fs.writeFile(file, value)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.warn(`[e2e-failure] ${path.basename(file)}: ${message}`)
  }
}

/**
 * Saves the page state of one failing attempt under the runner temp.
 * Never throws, so it cannot hide the case error.
 */
async function saveFailureDump(params) {
  const { driver, name, width, attempt, error, consoleBuffer, appOrigin, diagnostics } = params

  if (driver === undefined) {
    return false
  }

  const dir = failureDirectory({ name, width, attempt })

  try {
    await fs.mkdir(dir, { recursive: true })
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught)
    console.warn(`[e2e-failure] ${dir}: ${message}`)

    return false
  }

  console.log(`# failure ${name} ${String(width)} attempt ${String(attempt)} -> ${dir}`)

  let state = null

  try {
    state = await driver.evaluate(`(() => {
      const activeTabs = [...document.querySelectorAll('[role="tab"][aria-selected="true"]')].map((node) => {
        return node.innerText.trim()
      })
      return {
        url: location.href,
        origin: location.origin,
        activeTab: activeTabs[0] ?? null,
        activeTabs,
      }
    })()`)
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught)
    console.warn(`[e2e-failure] page state: ${message}`)
  }

  const storageSkipped = isAppOrigin(state?.origin, appOrigin)
    ? null
    : `location.origin ${state?.origin ?? 'unknown'} is not the app origin ${appOrigin ?? 'unknown'}`

  if (storageSkipped === null) {
    try {
      state.localStorage = await driver.evaluate('Object.fromEntries(Object.entries(localStorage))')
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.warn(`[e2e-failure] local storage: ${message}`)
    }
  }

  const bootState = await probeBootState(driver)
  const bootLine = formatBootState(bootState)
  const pendingRequests = driver.pendingRequests?.() ?? []
  const stalledLoad = driver.stalledLoad ?? null
  const navigation = await readNavigation(driver)

  const meta = {
    case: name,
    width,
    attempt,
    error,
    boot: bootLine,
    url: state?.url ?? null,
    origin: state?.origin ?? null,
    storageSkipped,
    activeTab: state?.activeTab ?? null,
    activeTabs: state?.activeTabs ?? [],
    stalledLoad,
    pendingRequests,
    navigation,
    savedAt: new Date().toISOString(),
  }

  await writeFailureFile(path.join(dir, 'boot-state.json'), async () => {
    return `${JSON.stringify(bootState, null, 2)}\n`
  })

  await writeFailureFile(path.join(dir, 'navigation.json'), async () => {
    return `${JSON.stringify(navigation, null, 2)}\n`
  })

  await writeFailureFile(path.join(dir, 'pending-requests.json'), async () => {
    return `${JSON.stringify(pendingRequests, null, 2)}\n`
  })

  await writeFailureFile(path.join(dir, 'meta.json'), async () => {
    return `${JSON.stringify(meta, null, 2)}\n`
  })

  await writeFailureFile(path.join(dir, 'diagnostics.txt'), async () => {
    if (diagnostics === undefined) {
      return null
    }

    return formatFailureDiagnostics({ name, width, attempt, diagnostics })
  })

  await writeFailureFile(path.join(dir, 'local-storage.json'), async () => {
    if (state?.localStorage === undefined) {
      return null
    }

    return `${JSON.stringify(state.localStorage, null, 2)}\n`
  })

  await writeFailureFile(path.join(dir, 'page.html'), async () => {
    const html = await driver.evaluate('document.documentElement.outerHTML')

    return Buffer.from(html, 'utf8').subarray(0, FAILURE_HTML_BYTES)
  })

  await writeFailureFile(path.join(dir, 'console.txt'), async () => {
    const lines = consoleBuffer === undefined ? [] : consoleBuffer.lines

    return `${lines.slice(-FAILURE_CONSOLE_LINES).join('\n')}\n`
  })

  await writeFailureFile(path.join(dir, 'screenshot.png'), async () => {
    const shot = await driver.send('Page.captureScreenshot', { format: 'png' })

    return Buffer.from(shot.data, 'base64')
  })

  return true
}

/**
 * Adds the one-line boot summary to an error.
 * Skips when a mount helper already added it.
 */
async function withBootState(driver, message) {
  const navigation = await readNavigation(driver)
  const navigationText = formatNavigation(navigation)
  const stalledText = formatStalledLoad(driver.stalledLoad)
  const suffix = [navigationText, stalledText]
    .filter((part) => {
      return part !== ''
    })
    .join(' | ')
  const prefix =
    message.includes('boot screen=') || message.includes('boot probe')
      ? message
      : `${message} | ${await describeBootState(driver)}`

  return suffix === '' ? prefix : `${prefix} | ${suffix}`
}

const SERVER_FAILURE =
  /fetch failed|ECONNREFUSED|socket hang up|Timed out waiting|Server did not (?:become|restart)/

/**
 * Appends the app server tail when the case died talking to it.
 */
function withServerDiagnostics(context, message) {
  if (!SERVER_FAILURE.test(message)) {
    return message
  }

  return `${message}\n${context.server.diagnostics()}`
}

async function readNavigation(driver) {
  try {
    return (await driver.describeNavigation?.()) ?? null
  } catch {
    return null
  }
}

/**
 * One-line navigation snapshot so printRow shows the session and target.
 */
function formatNavigation(navigation) {
  if (navigation === null) {
    return ''
  }

  const navigate = navigation.navigate
  const navigateText =
    navigate === null
      ? 'navigate=none'
      : `navigate frame=${navigate.frameId ?? 'none'} loader=${navigate.loaderId ?? 'none'} error=${navigate.errorText ?? 'none'}`
  const targets = navigation.targets
    .map((target) => {
      return `${target.type}:${target.url}:${target.attached ? 'attached' : 'detached'}`
    })
    .join(' ; ')
  const pending = navigation.pending
    .map((request) => {
      return request.url
    })
    .join(' ; ')

  return `navigation path=${navigation.path} session=${navigation.sessionId ?? 'none'} ${navigateText} targets=[${targets}] pending=[${pending}]`
}

/**
 * Summary of the in-flight requests when the document never reached complete.
 * Kept on one line so printRow shows it.
 */
function formatStalledLoad(stalled) {
  if (stalled === undefined || stalled === null) {
    return ''
  }

  const pending = stalled.pending.map((request) => {
    return `${request.url} (${request.type}, ${request.initiator}, ${request.startedAt})`
  })

  return `load stalled readyState=${stalled.readyState} pending=${String(stalled.pending.length)} ${pending.join(' ; ')}`
}

/**
 * Runs one case and retries once after a transient timeout or navigation loss.
 */
async function runCase(params) {
  const { entry, context, reset, width, consoleBuffer } = params
  const driver = context.driver
  let ms = 0
  let retries = 0
  let error
  const probeThrottle = Number(process.env.E2E_CPU_THROTTLE ?? '0')
  const isProbeThrottled = Number.isInteger(probeThrottle) && probeThrottle > 0

  // The CPU rate is the only local stand-in for the slower CI runner.
  if (isProbeThrottled) {
    await driver.setCpuThrottling(probeThrottle)
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const attemptStarted = Date.now()

    driver.caseId = entry.name
    driver.slowWaits = []

    try {
      await entry.run(context)
      ms = Date.now() - attemptStarted
      error = undefined
      break
    } catch (caught) {
      ms = Date.now() - attemptStarted
      const message = caught instanceof Error ? caught.message : String(caught)
      error = withServerDiagnostics(context, await withBootState(context.driver, message))
      await saveFailureDump({
        driver: context.driver,
        name: entry.name,
        width,
        attempt: attempt + 1,
        error,
        consoleBuffer,
        appOrigin: new URL(context.server.baseUrl).origin,
        diagnostics: context.server.diagnostics(),
      })

      const isTimeout = error.includes('CDP timeout') || error.includes('Timed out waiting')
      const isTransient = error.includes('Inspected target navigated or closed')

      if (attempt > 0 || (!isTimeout && !isTransient)) {
        break
      }

      retries = attempt + 1
      console.log(retryLogLine(entry.name, caught))
      await new Promise((resolve) => {
        setTimeout(resolve, CASE_RETRY_MS)
      })

      const resetStarted = Date.now()

      try {
        await reset()
      } catch (resetCaught) {
        const message = resetCaught instanceof Error ? resetCaught.message : String(resetCaught)
        error = withServerDiagnostics(context, await withBootState(context.driver, message))
        await saveFailureDump({
          driver: context.driver,
          name: entry.name,
          width,
          attempt: attempt + 2,
          error,
          consoleBuffer,
          appOrigin: new URL(context.server.baseUrl).origin,
          diagnostics: context.server.diagnostics(),
        })
        break
      }

      if (process.env.E2E_RESET_TIMING?.trim() === '1') {
        console.log(`# reset ${entry.name} ${String(Date.now() - resetStarted)}ms`)
      }
    }
  }

  const slowWaits = driver.slowWaits

  if (isProbeThrottled) {
    await driver.setCpuThrottling(1)
  }

  // The next reset must not attribute its waits to this case.
  driver.caseId = undefined
  driver.slowWaits = []

  // The timing budget measures the passing attempt, not both attempts.
  return { ms, error, retries, slowWaits }
}

/**
 * Polls the app server health for its RSS while a case runs.
 * The mask composite is the one place where the server and the engine crowd the runner.
 */
function startRssSampler(readServer) {
  let maxServerRssMb = 0
  let maxChildRssMb = 0
  let isSampling = false

  const timer = setInterval(async () => {
    if (isSampling) {
      return
    }

    const server = readServer()

    if (server === null) {
      return
    }

    isSampling = true

    try {
      const health = await server.api('/api/health')
      maxServerRssMb = Math.max(maxServerRssMb, health?.rssMb ?? 0)
      maxChildRssMb = Math.max(maxChildRssMb, health?.childRssMb ?? 0)
    } catch {
      // A restarting server fails one sample. The next one lands.
    }

    isSampling = false
  }, RSS_SAMPLE_MS)

  return {
    reset() {
      maxServerRssMb = 0
      maxChildRssMb = 0
    },
    summary() {
      return `max server ${String(maxServerRssMb)} MB child ${String(maxChildRssMb)} MB`
    },
    stop() {
      clearInterval(timer)
    },
  }
}

async function runShard(params) {
  const { width, height, shardIndex, shardCount, rows, shardWalls, entries } = params
  const label = `${String(width)} s${String(shardIndex + 1)}`
  const files = new Set(entries.map((entry) => entry.file)).size
  const started = Date.now()

  console.log(
    `\n# ${label} of ${String(shardCount)} ${String(files)} files ${String(entries.length)} cases`,
  )
  let serverEnv = {}
  let serverRoot = null
  let serverBrowserMode = false
  let server = null
  let browser = null
  let consoleBuffer = null
  let rssSampler = null
  let logIndex = 0
  let seed = null
  let previousName
  const retried = []

  try {
    server = await startServer({ serverEnv })
    browser = await startBrowser(width, height, { appUrl: server.baseUrl })
    await assertHoverMedia(browser.driver)
    consoleBuffer = attachConsole(browser.driver)
    const context = makeContext({ browser, server, width, height })
    rssSampler = RSS_TRACE ? startRssSampler(() => server) : null

    for (const entry of entries) {
      // A case with its own serverEnv gets a fresh server so the env applies.
      // A function value lets a case keep one root per width shard.
      const nextEnv =
        typeof entry.serverEnv === 'function' ? entry.serverEnv(width) : (entry.serverEnv ?? {})
      const nextRoot =
        typeof entry.storageRoot === 'function'
          ? entry.storageRoot(width)
          : (entry.storageRoot ?? null)
      const nextBrowserMode = entry.browserMode === true

      if (
        entry.fresh === true ||
        nextRoot !== serverRoot ||
        nextBrowserMode !== serverBrowserMode ||
        !isSameEnv(nextEnv, serverEnv)
      ) {
        await server.stop()
        await cleanupStorage(server)
        serverEnv = nextEnv
        serverRoot = nextRoot
        serverBrowserMode = nextBrowserMode
        server = await startServer({
          serverEnv,
          storageRoot: nextRoot ?? undefined,
          browserMode: nextBrowserMode,
        })
        context.setServer(server)
        logIndex = 0
        seed = null
        previousName = undefined
      }

      const needsSeed = entry.needsSeed !== false

      if (needsSeed && seed === null) {
        const record = await seedImage(server, `e2e reset seed ${String(width)}`)
        seed = { recordId: record.id }
      }

      const reset = async () => {
        await resetPage({
          driver: context.driver,
          server,
          seed,
          needsSeed,
          previousName,
          width,
          height,
        })
      }

      context.reset = reset

      const resetStarted = Date.now()
      let resetError

      consoleBuffer.clear()
      rssSampler?.reset()

      try {
        await reset()
      } catch (caught) {
        resetError = caught instanceof Error ? caught.message : String(caught)
      }

      const resetMs = Date.now() - resetStarted

      if (process.env.E2E_RESET_TIMING?.trim() === '1') {
        console.log(`# reset ${entry.name} ${String(resetMs)}ms`)
      }

      if (resetError !== undefined) {
        await saveFailureDump({
          driver: context.driver,
          name: entry.name,
          width,
          attempt: 1,
          error: resetError,
          consoleBuffer,
          appOrigin: new URL(server.baseUrl).origin,
          diagnostics: server.diagnostics(),
        })
      }

      const outcome =
        resetError === undefined
          ? await runCase({ entry, context, reset, width, consoleBuffer })
          : { ms: resetMs, error: resetError }

      if (resetError === undefined) {
        outcome.ms += resetMs
      }

      let error = outcome.error

      const blocked = outboundBlocked(server.logs.slice(logIndex))
      logIndex = server.logs.length
      outbound += blocked.length

      if (blocked.length > 0 && entry.allowsOutbound !== true) {
        const url = blocked[0].slice(OUTBOUND_MARKER.length + 1)
        const violation = `Outbound request blocked in mock mode: ${url}`
        error = error === undefined ? violation : `${error}\n${violation}`
      }

      await clearImageDraft(context.driver)

      try {
        await settleGenerations(server)
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : String(caught)
        const violation = `Generations did not settle: ${message}`
        error = error === undefined ? violation : `${error}\n${violation}`
      }

      const retries = outcome.retries ?? 0

      if (error !== undefined && outcome.error === undefined) {
        await saveFailureDump({
          driver: context.driver,
          name: entry.name,
          width,
          attempt: retries + 1,
          error,
          consoleBuffer,
          appOrigin: new URL(server.baseUrl).origin,
          diagnostics: server.diagnostics(),
        })
      }

      if (retries > 0) {
        retried.push(entry.name)
      }

      rows.push({
        width,
        shard: shardIndex + 1,
        file: entry.file,
        name: entry.name,
        isPass: error === undefined,
        ms: outcome.ms,
        retries,
        error,
        slowWaits: outcome.slowWaits ?? [],
      })
      printRow(rows.at(-1))

      if (error !== undefined) {
        const parts = [server.diagnostics()]

        if (rssSampler !== null) {
          parts.push(`--- rss ---\n${rssSampler.summary()}`)
        }

        console.log(
          formatFailureDiagnostics({
            name: entry.name,
            width,
            attempt: retries + 1,
            diagnostics: parts.join('\n'),
          }),
        )
      }

      if (rssSampler !== null) {
        console.log(`# rss ${entry.name} ${String(width)} ${rssSampler.summary()}`)
      }

      previousName = entry.name
    }

    console.log(retrySummaryLine(label, retried))
  } finally {
    if (rssSampler !== null) {
      rssSampler.stop()
    }

    if (consoleBuffer !== null) {
      consoleBuffer.stop()
    }

    if (browser !== null) {
      await stopBrowser(browser)
    }

    if (server !== null) {
      await server.stop()
      await cleanupStorage(server)
    }

    shardWalls.push({ width, shard: shardIndex + 1, ms: Date.now() - started })
  }
}

function shardCountFromEnv() {
  const raw = process.env.E2E_SHARDS?.trim()

  if (raw === undefined || raw === '') {
    return DEFAULT_SHARDS
  }

  const value = Number(raw)

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Bad E2E_SHARDS: ${raw}`)
  }

  return value
}

function shardConcurrencyFromEnv() {
  const raw = process.env.E2E_SHARD_CONCURRENCY?.trim()

  if (raw === undefined || raw === '') {
    return Infinity
  }

  const value = Number(raw)

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Bad E2E_SHARD_CONCURRENCY: ${raw}`)
  }

  return value
}

/**
 * Runs every task, at most `limit` at once.
 * Returns `allSettled` shaped outcomes so one failure never stops the rest.
 */
async function settleTasks(tasks, limit) {
  if (!Number.isFinite(limit)) {
    return Promise.allSettled(
      tasks.map((task) => {
        return task()
      }),
    )
  }

  const outcomes = new Array(tasks.length)
  let cursor = 0

  async function drain() {
    while (cursor < tasks.length) {
      const index = cursor
      cursor += 1

      try {
        const value = await tasks[index]()
        outcomes[index] = { status: 'fulfilled', value }
      } catch (reason) {
        outcomes[index] = { status: 'rejected', reason }
      }
    }
  }

  const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => {
    return drain()
  })

  await Promise.all(workers)

  return outcomes
}

async function readTimingsFile(file) {
  const raw = await fs.readFile(file, 'utf8').catch(() => null)

  if (raw === null) {
    return []
  }

  try {
    return parseTimings(JSON.parse(raw))
  } catch {
    return []
  }
}

async function readTimings() {
  const baseline = await readTimingsFile(BASELINE_TIMINGS_FILE)
  const local = await readTimingsFile(TIMINGS_FILE)

  return mergeTimings(baseline, local)
}

async function writeTimings(rows) {
  const previous = await readTimingsFile(TIMINGS_FILE)
  const current = rows.map((row) => {
    return { file: row.file, case: row.name, width: row.width, ms: row.ms, retries: row.retries }
  })
  const merged = mergeTimings(previous, current)

  await fs.writeFile(TIMINGS_FILE, `${JSON.stringify(merged, null, 2)}\n`)
}

async function runMain() {
  const started = Date.now()
  const loaded = await loadCases()
  const changed = changedRefFromArgs(process.argv)
  const matched = (
    changed.isChanged ? filterChangedCases(loaded, changed.ref ?? resolveChangedBase()) : loaded
  ).filter((entry) => {
    if (isPerfSuite) {
      return isPerfCase(entry)
    }

    // An explicit --case may still target a perf case. The default run and
    // --skip-perf leave the perf cases out of the whole-suite run.
    if (caseFilters !== null) {
      return true
    }

    return !isPerfCase(entry)
  })

  if (changed.isChanged && matched.length === 0) {
    console.log(CHANGED_EMPTY_WARNING)
    return 0
  }

  const cases =
    caseFilters === null
      ? matched
      : matched.filter((entry) => {
          return matchesCaseFilters(entry.name, caseFilters)
        })

  if (cases.length === 0) {
    throw new Error(`No case matches --case=${caseFilters === null ? '' : caseFilters.join(',')}`)
  }

  const selectedWidths = selectRunWidths({
    runWidths,
    cases,
    hasCaseFilter: caseFilters !== null || isPerfSuite,
  })

  if (process.argv.includes('--list')) {
    for (const entry of cases) {
      const widths = entry.widths.join(',')
      console.log(`${entry.name} [${widths}] ${entry.file} ${entry.globs.join(' ')}`)
    }

    const timings = await readTimings()
    const shardCount = shardCountFromEnv()

    for (const width of selectedWidths) {
      const entries = cases.filter((entry) => {
        return entry.widths.includes(width)
      })

      if (entries.length === 0) {
        throw new Error(`No case runs at width ${String(width)}`)
      }

      const shards = planShards({ entries, shardCount, durations: timingsByFile(timings, width) })
      printPlan({ width, shards })
    }

    return 0
  }

  for (const width of selectedWidths) {
    if (!Number.isFinite(width) || width <= 0) {
      throw new Error(`Bad width: ${String(width)}`)
    }
  }

  if (!Number.isFinite(height) || height <= 0) {
    throw new Error(`Bad height: ${String(height)}`)
  }

  const attachedPort = process.env.E2E_CDP_PORT?.trim()
  const shardCount = shardCountFromEnv()

  if (attachedPort === undefined || attachedPort === '') {
    await findChrome()
  } else {
    const closedTargets = await clearStaleAttachedPages(attachedPort)

    console.log(`# closed ${String(closedTargets)} stale page targets`)
  }

  await clearStaleChromeProfiles()
  await buildApp()

  const timings = await readTimings()
  const rows = []
  const shardWalls = []
  const tasks = []
  const runCases =
    repeatCount === 1
      ? cases
      : cases.flatMap((entry) => {
          return Array.from({ length: repeatCount }, () => {
            return entry
          })
        })
  const soloCases = selectSoloForPart({
    entries: runCases.filter((entry) => {
      return isTracingCase(entry)
    }),
    part,
  })
  const plannedCases = runCases.filter((entry) => {
    return !isTracingCase(entry)
  })

  // One build. Every width runs at once, each split into shards by last duration.
  for (const width of selectedWidths) {
    const plannedForWidth = plannedCases.filter((entry) => {
      return entry.widths.includes(width)
    })
    const entries =
      part === null
        ? plannedForWidth
        : selectPartEntries({
            entries: plannedForWidth,
            partIndex: part.index,
            partCount: part.count,
            durations: timingsByFile(timings, width),
          })

    if (entries.length === 0) {
      const hasSoloAtWidth = soloCases.some((entry) => {
        return entry.widths.includes(width)
      })

      if (part !== null) {
        console.log(
          `# part ${String(part.index + 1)}/${String(part.count)} has no planned cases at ${String(width)}`,
        )
        continue
      }

      if (hasSoloAtWidth) {
        continue
      }

      throw new Error(`No case runs at width ${String(width)}`)
    }

    const shards = planShards({ entries, shardCount, durations: timingsByFile(timings, width) })

    if (process.env.E2E_PLAN?.trim() === '1') {
      printPlan({ width, shards })
    }

    for (const shard of shards) {
      tasks.push(() => {
        return runShard({
          width,
          height,
          shardIndex: shard.index,
          shardCount: shards.length,
          rows,
          shardWalls,
          entries: shard.entries,
        })
      })
    }
  }

  const outcomes = await settleTasks(tasks, shardConcurrencyFromEnv())
  const failedTasks = outcomes.filter((outcome) => {
    return outcome.status === 'rejected'
  })

  // Timing cases trace the whole browser, so they run alone after every shard.
  for (const solo of soloCases) {
    for (const width of selectedWidths) {
      if (!solo.widths.includes(width)) {
        continue
      }

      try {
        await runShard({
          width,
          height,
          shardIndex: 0,
          shardCount: 1,
          rows,
          shardWalls,
          entries: [solo],
        })
      } catch (error) {
        failedTasks.push({ status: 'rejected', reason: error })
      }
    }
  }

  await writeTimings(rows)

  const perfSummary = renderPerfSummary()

  if (perfSummary !== '') {
    console.log(`\n${perfSummary}`)

    const summaryPath = process.env.GITHUB_STEP_SUMMARY

    if (summaryPath !== undefined && summaryPath !== '') {
      await fs.appendFile(summaryPath, `${perfSummary}\n`)
    }
  }

  for (const outcome of failedTasks) {
    console.error(outcome.reason)
  }

  const passed = rows.filter((row) => {
    return row.isPass
  }).length
  const failed = rows.length - passed

  console.log(
    `\n${String(passed)}/${String(rows.length)} passed, ${String(failed)} failed, ${String(outbound)} outbound blocked`,
  )

  for (const wall of shardWalls) {
    console.log(`# wall ${String(wall.width)} s${String(wall.shard)} ${String(wall.ms)}ms`)
  }

  console.log(`# total ${String(Date.now() - started)}ms`)

  printSlowest(rows)
  printSlowWaits(rows)

  return failed + failedTasks.length
}

/**
 * Direct runs take the shared e2e lock so another process never clears this
 * run's isolated page context. Serial children already hold it in the parent.
 */
async function main() {
  process.env.E2E_FAST ||= '1'

  if (process.env.E2E_SERIAL_CHILD === '1') {
    return runMain()
  }

  const lock = await acquireE2eLock()

  if (lock === null) {
    console.error(`LOCK timeout after ${String(E2E_LOCK_GIVE_UP_MS / 1000)}s`)

    process.exit(2)
  }

  console.log(`LOCK wait ${String(lock.waitMs)}`)

  const handleSignal = (signal) => {
    void lock.release().finally(() => {
      process.kill(process.pid, signal)
    })
  }

  process.once('SIGINT', () => {
    handleSignal('SIGINT')
  })

  process.once('SIGTERM', () => {
    handleSignal('SIGTERM')
  })

  try {
    return await runMain()
  } finally {
    await lock.release()
  }
}

main()
  .then((failed) => {
    process.exit(exitCodeFor(failed))
  })
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
