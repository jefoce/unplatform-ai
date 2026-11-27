import fs from 'node:fs/promises'
import path from 'node:path'

import * as alphaChecker from './cases/alpha-checker.mjs'
import * as blurBackground from './cases/blur-background.mjs'
import * as cardActions from './cases/card-actions.mjs'
import * as cleanUp from './cases/clean-up.mjs'
import * as controlHeight from './cases/control-heights.mjs'
import * as csp from './cases/csp.mjs'
import * as credits from './cases/credits.mjs'
import * as custom from './cases/custom.mjs'
import * as customHealth from './cases/custom-health.mjs'
import * as details from './cases/details.mjs'
import * as editStack from './cases/edit-stack.mjs'
import * as entryPoint from './cases/entry-points.mjs'
import * as failure from './cases/failure.mjs'
import * as feed from './cases/feed.mjs'
import * as folderTile from './cases/folder-tile.mjs'
import * as glass from './cases/glass.mjs'
import * as imageFirst from './cases/image-first.mjs'
import * as imageReload from './cases/image-reload.mjs'
import * as landmark from './cases/landmarks.mjs'
import * as layout from './cases/layout.mjs'
import * as like from './cases/like.mjs'
import * as mask from './cases/mask.mjs'
import * as maskGuide from './cases/mask-guide.mjs'
import * as maskHighlight from './cases/mask-highlight.mjs'
import * as zoomClip from './cases/mask-zoom.mjs'
import * as maskMode from './cases/mask-mode.mjs'
import * as matting from './cases/matting.mjs'
import * as menu from './cases/menu.mjs'
import * as missingImage from './cases/missing-image.mjs'
import * as models from './cases/models.mjs'
import * as motion from './cases/motion.mjs'
import * as panelTab from './cases/panel-tabs.mjs'
import * as persistence from './cases/persistence.mjs'
import * as pickerTile from './cases/picker-tile.mjs'
import * as prompt from './cases/prompt.mjs'
import * as reference from './cases/references.mjs'
import * as restore from './cases/restore.mjs'
import * as selection from './cases/selection.mjs'
import * as session from './cases/session.mjs'
import * as settings from './cases/settings.mjs'
import * as smoothMotion from './cases/smooth-motion.mjs'
import * as status from './cases/status.mjs'
import * as upscale from './cases/upscale.mjs'
import * as videoTool from './cases/video-tools.mjs'
import * as viewer from './cases/viewer.mjs'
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

const FULL_WIDTHS = [1440, 2560]
const HEIGHT = 900
const OUTBOUND_MARKER = '[e2e-outbound] blocked'
const CASE_RETRY_MS = 2_000

let outbound = 0

function withWidths(entries, widths) {
  return entries.map((entry) => {
    return { ...entry, widths }
  })
}

const CASES = [
  ...withWidths(alphaChecker.alphaCheckerCases, alphaChecker.widths),
  ...withWidths(imageFirst.imageFirstCases, imageFirst.widths),
  ...withWidths(imageReload.imageReloadCases, imageReload.widths),
  ...withWidths(landmark.landmarkCases, landmark.widths),
  ...withWidths(blurBackground.blurBackgroundCases, blurBackground.widths),
  ...withWidths(cardActions.cardActionsCases, cardActions.widths),
  ...withWidths(cleanUp.cleanUpCases, cleanUp.widths),
  ...withWidths(controlHeight.controlHeightCases, controlHeight.widths),
  ...withWidths(csp.cspCases, csp.widths),
  ...withWidths(credits.creditsCases, credits.widths),
  ...withWidths(custom.customCases, custom.widths),
  ...withWidths(customHealth.customHealthCases, customHealth.widths),
  ...withWidths(details.detailsCases, details.widths),
  ...withWidths(editStack.editStackCases, editStack.widths),
  ...withWidths(entryPoint.entryPointCases, entryPoint.widths),
  ...withWidths(feed.feedCases, feed.widths),
  ...withWidths(folderTile.folderTileCases, folderTile.widths),
  ...withWidths(like.likeCases, like.widths),
  ...withWidths(matting.mattingCases, matting.widths),
  ...withWidths(mask.maskCases, mask.widths),
  ...withWidths(maskGuide.maskGuideCases, maskGuide.widths),
  ...withWidths(maskHighlight.maskHighlightCases, maskHighlight.widths),
  ...withWidths(zoomClip.zoomClipCases, zoomClip.widths),
  ...withWidths(maskMode.maskModeCases, maskMode.widths),
  ...withWidths(failure.failureCases, failure.widths),
  ...withWidths(selection.selectionCases, selection.widths),
  ...withWidths(session.sessionCases, session.widths),
  ...withWidths(settings.settingsCases, settings.widths),
  ...withWidths(smoothMotion.smoothMotionCases, smoothMotion.widths),
  ...withWidths(status.statusCases, status.widths),
  ...withWidths(upscale.upscaleCases, upscale.widths),
  ...withWidths(videoTool.videoToolCases, videoTool.widths),
  ...withWidths(viewer.viewerCases, viewer.widths),
  ...withWidths(reference.referenceCases, reference.widths),
  ...withWidths(restore.restoreCases, restore.widths),
  ...withWidths(persistence.persistenceCases, persistence.widths),
  ...withWidths(prompt.promptCases, prompt.widths),
  ...withWidths(layout.layoutCases, layout.widths),
  ...withWidths(menu.menuCases, menu.widths),
  ...withWidths(missingImage.missingImageCases, missingImage.widths),
  ...withWidths(models.modelsCases, models.widths),
  ...withWidths(motion.motionCases, motion.widths),
  ...withWidths(panelTab.panelTabCases, panelTab.widths),
  ...withWidths(pickerTile.pickerTileCases, pickerTile.widths),
  ...withWidths(glass.glassCases, glass.widths),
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
const runWidths = requestedWidths === null ? FULL_WIDTHS : requestedWidths.map(Number)
const height = requestedHeight === undefined ? HEIGHT : Number(requestedHeight)
const cases =
  caseFilter === undefined ? CASES : CASES.filter((entry) => entry.name.includes(caseFilter))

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
    const entries = cases.filter((entry) => entry.widths.includes(width))

    if (entries.length === 0) {
      continue
    }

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
