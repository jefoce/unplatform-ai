import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { seedVideo } from '../lib/server.mjs'

const WAIT_MS = 60_000
const POLL_MS = 250

const sleep = (ms) => {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function mssOf(seconds) {
  const total = Math.floor(seconds)
  const minutes = Math.floor(total / 60)
  const rest = total % 60
  return `${String(minutes)}:${String(rest).padStart(2, '0')}`
}

async function appendSmoothVersion(server, recordId) {
  const started = await server.api('/api/tools', {
    method: 'POST',
    body: JSON.stringify({
      role: 'smooth_motion',
      engine: 'builtin',
      source: { recordKind: 'video', recordId },
      fromVersionId: null,
      inputs: { mode: '2x' },
      origin: { kind: 'tool', tool: 'smooth_motion', options: {} },
      destination: 'version',
    }),
  })
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    let stack = null

    try {
      stack = await server.api(`/api/edits/${recordId}`)
    } catch (error) {
      if (!(error instanceof Error && error.message.includes(': 404 '))) {
        throw error
      }
    }

    const versions = Array.isArray(stack?.versions) ? stack.versions : []
    const version = versions.find((entry) => {
      return entry.toolId === started.id && entry.status === 'completed'
    })

    if (version !== undefined) {
      return version
    }

    const current = await server.api(`/api/tools/${started.id}`)

    if (current.status === 'failed' || current.status === 'cancelled') {
      throw new Error(`The Smooth motion run is ${current.status}`)
    }

    await sleep(POLL_MS)
  }

  throw new Error(`No Smooth motion version on ${recordId}`)
}

async function detailsTimeCase(context) {
  const { driver, server } = context
  const record = await seedVideo(server, `e2e details time ${String(Date.now())}`, {
    duration: 5,
    resolution: '480p',
  })

  try {
    const version = await appendSmoothVersion(server, record.id)

    await openApp(context)
    await gotoTab(driver, 'Video')
    await setView(driver, 'Grid')
    const tile = `#history-item-${record.id}`
    await driver.waitFor(`window.__e2e.exists(${JSON.stringify(tile)})`, WAIT_MS, 'the video tile')
    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(
      `(() => {
        const video = document.querySelector('[data-viewer-item] video')
        return video !== null && video.readyState >= 1 && video.error === null
      })()`,
      WAIT_MS,
      'the record media file',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-details-panel] [data-edit-version=${JSON.stringify(version.id)}]')`,
      WAIT_MS,
      'the Smooth motion version row',
    )
    await driver.waitFor(
      `(() => {
        const img = document.querySelector('[data-details-panel] [data-edit-version=${JSON.stringify(version.id)}] [data-version-thumb] img')
        return img !== null && img.complete && img.naturalWidth > 0
      })()`,
      WAIT_MS,
      'the version thumbnail',
    )
    await driver.click(
      `[data-details-panel] [data-edit-version=${JSON.stringify(version.id)}] [data-version-open]`,
    )
    await driver.waitFor(
      `(() => {
        const stage = document.querySelector('[data-version-stage]')
        const backdrop = document.querySelector('[data-media-stage] [data-stage-backdrop] img')
        if (stage === null || backdrop === null) return false
        const poster = stage.querySelector('img[src*="/api/thumbs/"]')
        const isPosterLoaded = poster !== null && poster.complete && poster.naturalWidth > 0
        const isBackdropLoaded = backdrop.complete && backdrop.naturalWidth > 0
        return isPosterLoaded && isBackdropLoaded
      })()`,
      WAIT_MS,
      'the viewed version posters',
    )
    await driver.waitFor(
      `window.__e2e.exists('[data-details-footer] [data-video-time="done"]')`,
      WAIT_MS,
      'the viewed version run time',
    )

    const run = await server.api(`/api/tools/${version.toolId}`)

    if (run.status !== 'completed') {
      throw new Error(`The viewed Smooth motion run is ${run.status}`)
    }

    const runSec = (Date.parse(run.updatedAt) - Date.parse(run.startedAt ?? run.createdAt)) / 1000
    const shown = await driver.evaluate(`(() => {
      const node = document.querySelector('[data-details-footer] [data-video-time]')
      return node === null ? null : { text: node.innerText.trim(), kind: node.getAttribute('data-video-time') }
    })()`)
    // The viewed tool version shows its own run time, not the clip length.
    const expected = mssOf(runSec)

    if (shown === null || shown.kind !== 'done' || shown.text !== expected) {
      throw new Error(`The details time is ${JSON.stringify(shown)}, expected ${expected}`)
    }
  } finally {
    await server.api(`/api/generations/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/details/**']

export const detailsTimeCases = [
  {
    name: 'details/time-length',
    run: detailsTimeCase,
  },
]
