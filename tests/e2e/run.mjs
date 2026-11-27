import fs from 'node:fs/promises'
import path from 'node:path'

import { alphaCheckerCases } from './cases/alpha-checker.mjs'
import { blurBackgroundCases } from './cases/blur-background.mjs'
import { cardActionsCases } from './cases/card-actions.mjs'
import { cleanUpCases } from './cases/clean-up.mjs'
import { controlHeightCases } from './cases/control-heights.mjs'
import { cspCases } from './cases/csp.mjs'
import { creditsCases } from './cases/credits.mjs'
import { customCases } from './cases/custom.mjs'
import { customHealthCases } from './cases/custom-health.mjs'
import { detailsCases } from './cases/details.mjs'
import { editStackCases } from './cases/edit-stack.mjs'
import { entryPointCases } from './cases/entry-points.mjs'
import { failureCases } from './cases/failure.mjs'
import { feedCases } from './cases/feed.mjs'
import { folderTileCases } from './cases/folder-tile.mjs'
import { glassCases } from './cases/glass.mjs'
import { imageFirstCases } from './cases/image-first.mjs'
import { imageReloadCases } from './cases/image-reload.mjs'
import { landmarkCases } from './cases/landmarks.mjs'
import { layoutCases } from './cases/layout.mjs'
import { likeCases } from './cases/like.mjs'
import { maskCases } from './cases/mask.mjs'
import { maskGuideCases } from './cases/mask-guide.mjs'
import { maskHighlightCases } from './cases/mask-highlight.mjs'
import { zoomClipCases } from './cases/mask-zoom.mjs'
import { maskModeCases } from './cases/mask-mode.mjs'
import { mattingCases } from './cases/matting.mjs'
import { menuCases } from './cases/menu.mjs'
import { missingImageCases } from './cases/missing-image.mjs'
import { modelsCases } from './cases/models.mjs'
import { motionCases } from './cases/motion.mjs'
import { panelTabCases } from './cases/panel-tabs.mjs'
import { persistenceCases } from './cases/persistence.mjs'
import { pickerTileCases } from './cases/picker-tile.mjs'
import { promptCases } from './cases/prompt.mjs'
import { referenceCases } from './cases/references.mjs'
import { restoreCases } from './cases/restore.mjs'
import { selectionCases } from './cases/selection.mjs'
import { sessionCases } from './cases/session.mjs'
import { settingsCases } from './cases/settings.mjs'
import { smoothMotionCases } from './cases/smooth-motion.mjs'
import { statusCases } from './cases/status.mjs'
import { upscaleCases } from './cases/upscale.mjs'
import { videoToolCases } from './cases/video-tools.mjs'
import { viewerCases } from './cases/viewer.mjs'
import {
  assertHoverMedia,
  clearStaleChromeProfiles,
  findChrome,
  startBrowser,
  stopBrowser,
  TEMP_BASE,
} from './lib/cdp.mjs'
import { exitCodeFor } from './lib/exit-code.mjs'
import {
  buildApp,
  seedFailedImage,
  seedImage,
  seedVideo,
  settleGenerations,
  startServer,
} from './lib/server.mjs'

const WIDTHS = [1280, 1728, 2560]
const LANDMARK_WIDTHS = [1280, 1440, 1728, 2560]
const HEIGHT = 900
const OUTBOUND_MARKER = '[e2e-outbound] blocked'
const CASE_RETRY_MS = 2_000

let outbound = 0

const CASES = [
  ...alphaCheckerCases,
  ...imageFirstCases,
  ...imageReloadCases,
  ...landmarkCases,
  ...blurBackgroundCases,
  ...cardActionsCases,
  ...cleanUpCases,
  ...controlHeightCases,
  ...cspCases,
  ...creditsCases,
  ...customCases,
  ...customHealthCases,
  ...detailsCases,
  ...editStackCases,
  ...entryPointCases,
  ...feedCases,
  ...folderTileCases,
  ...likeCases,
  ...mattingCases,
  ...maskCases,
  ...maskGuideCases,
  ...maskHighlightCases,
  ...zoomClipCases,
  ...maskModeCases,
  ...failureCases,
  ...selectionCases,
  ...sessionCases,
  ...settingsCases,
  ...smoothMotionCases,
  ...statusCases,
  ...upscaleCases,
  ...videoToolCases,
  ...viewerCases,
  ...referenceCases,
  ...restoreCases,
  ...persistenceCases,
  ...promptCases,
  ...layoutCases,
  ...menuCases,
  ...missingImageCases,
  ...modelsCases,
  ...motionCases,
  ...panelTabCases,
  ...pickerTileCases,
  ...glassCases,
]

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
const caseFilter = argValue('--case=')
const widths = requestedWidths === null ? WIDTHS : requestedWidths.map(Number)
const height = requestedHeight === undefined ? HEIGHT : Number(requestedHeight)
const cases =
  caseFilter === undefined ? CASES : CASES.filter((entry) => entry.name.includes(caseFilter))

function isLandmarkCase(entry) {
  return entry.name.startsWith('landmarks/')
}

// Landmarks also compare at 1440 without widening the default suite.
const runWidths = [...widths]

if (requestedWidths === null && cases.some(isLandmarkCase)) {
  for (const width of LANDMARK_WIDTHS) {
    if (!runWidths.includes(width)) {
      runWidths.push(width)
    }
  }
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

function printRow(row) {
  const result = row.isPass ? 'PASS' : 'FAIL'
  const width = String(row.width).padEnd(5)
  const name = row.name.padEnd(46)
  const time = `${String(row.ms)}ms`.padEnd(8)
  const reason = row.error === undefined ? '' : ` ${row.error.split('\n')[0]}`

  console.log(`${width} ${name} ${result.padEnd(5)} ${time}${reason}`)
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

  await fs.rm(resolved, { recursive: true, force: true })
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

/**
 * Runs one case and retries once after a transient timeout.
 */
async function runCase(entry, context) {
  const started = Date.now()
  let error

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await entry.run(context)
      error = undefined
      break
    } catch (caught) {
      error = caught instanceof Error ? caught.message : String(caught)

      const isTimeout = error.includes('CDP timeout') || error.includes('Timed out waiting')

      if (attempt > 0 || !isTimeout) {
        break
      }

      console.log(`# retry ${entry.name} after a timeout`)
      await new Promise((resolve) => {
        setTimeout(resolve, CASE_RETRY_MS)
      })
    }
  }

  return { ms: Date.now() - started, error }
}

async function runWidth(params) {
  const { width, height, rows, entries } = params
  console.log(`\n# width ${String(width)}`)
  let serverEnv = {}
  let server = await startServer({ serverEnv })
  let browser = null
  let logIndex = 0

  try {
    browser = await startBrowser(width, height)
    await assertHoverMedia(browser.driver)
    const context = makeContext({ browser, server, width, height })

    for (const entry of entries) {
      // A case with its own serverEnv gets a fresh server so the env applies.
      const nextEnv = entry.serverEnv ?? {}

      if (entry.fresh === true || !isSameEnv(nextEnv, serverEnv)) {
        await server.stop()
        await cleanupStorage(server)
        serverEnv = nextEnv
        server = await startServer({ serverEnv })
        context.setServer(server)
        logIndex = 0
      }

      const outcome = await runCase(entry, context)
      let error = outcome.error

      const blocked = outboundBlocked(server.logs.slice(logIndex))
      logIndex = server.logs.length
      outbound += blocked.length

      if (blocked.length > 0) {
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

      rows.push({
        width,
        name: entry.name,
        isPass: error === undefined,
        ms: outcome.ms,
        error,
      })
      printRow(rows.at(-1))
    }
  } finally {
    if (browser !== null) {
      await stopBrowser(browser)
    }

    await server.stop()
    await cleanupStorage(server)
  }
}

async function main() {
  const started = Date.now()

  if (cases.length === 0) {
    throw new Error(`No case matches --case=${String(caseFilter)}`)
  }

  for (const width of runWidths) {
    if (!Number.isFinite(width) || width <= 0) {
      throw new Error(`Bad width: ${String(width)}`)
    }
  }

  if (!Number.isFinite(height) || height <= 0) {
    throw new Error(`Bad height: ${String(height)}`)
  }

  const attachedPort = process.env.E2E_CDP_PORT?.trim()

  if (attachedPort === undefined || attachedPort === '') {
    await findChrome()
  }

  await clearStaleChromeProfiles()
  await buildApp()

  const rows = []

  // One build, one server per width. Fresh cases and a changed serverEnv restart it empty.
  for (const width of runWidths) {
    const entries = widths.includes(width) ? cases : cases.filter(isLandmarkCase)
    await runWidth({ width, height, rows, entries })
  }

  const passed = rows.filter((row) => {
    return row.isPass
  }).length
  const failed = rows.length - passed

  console.log(
    `\n${String(passed)}/${String(rows.length)} passed, ${String(failed)} failed, ${String(outbound)} outbound blocked`,
  )
  console.log(`# total ${String(Date.now() - started)}ms`)

  return failed
}

main()
  .then((failed) => {
    process.exit(exitCodeFor(failed))
  })
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
