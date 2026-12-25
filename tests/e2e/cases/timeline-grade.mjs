import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { startBrowser, stopBrowser } from '../lib/cdp.mjs'
import { WEBGL_CHROME_FLAGS } from '../lib/chrome-flags.mjs'
import { openApp } from '../lib/dom.mjs'
import { assert, uploadFile } from '../lib/grade.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const SIZE = { width: 1280, height: 720 }

/** Cells per side of the grid the two pictures are compared on. Grain evens out inside a cell. */
const GRID = 24

/** Largest gap of one cell, and of the whole picture, in 8-bit steps. */
const CELL_GAP = 9
const PICTURE_GAP = 2

const FILM = {
  warmth: 12,
  contrast: 16,
  fade: 22,
  halation: 60,
  bloom: 40,
  grain: 50,
  grainSize: '16mm',
  grainColor: 35,
  soften: 50,
  vignette: 40,
  aberration: 60,
  distortion: 60,
  edgeBlur: 40,
  weave: 40,
  flicker: 40,
  dust: 40,
}

/** Lamps, hard edges and lines, so every effect has something to work on. */
function scene() {
  const lamps = [
    [200, 160],
    [640, 120],
    [1080, 200],
    [330, 560],
    [960, 520],
  ].map(([x, y]) => {
    return `<circle cx="${x}" cy="${y}" r="26" fill="#ffe9b0"/>`
  })

  const lines = Array.from({ length: 16 }, (_, index) => {
    return `<rect x="${index * 80 + 34}" y="300" width="12" height="120" fill="#c8d4e0"/>`
  })

  const svg = `<svg width="1280" height="720"><rect width="1280" height="720" fill="#28405e"/><rect y="440" width="1280" height="280" fill="#7a4a30"/>${lines.join('')}${lamps.join('')}</svg>`

  return sharp(Buffer.from(svg)).png().toBuffer()
}

function projectOf(upload, grade) {
  return {
    id: randomUUID(),
    name: `Film ${String(Date.now())}`,
    size: SIZE,
    fps: 24,
    tracks: [
      { id: 'V1', kind: 'video' },
      { id: 'A1', kind: 'audio' },
    ],
    clips: [
      {
        id: 'one',
        trackId: 'V1',
        label: 'Picture',
        kind: 'image',
        sourceRef: `uploads/${upload.id}`,
        startFrame: 0,
        durationFrames: 48,
        sourceInSec: 0,
        sourceDurationSec: null,
        sourceSize: SIZE,
        hasAudio: false,
        speed: 1,
        volume: 1,
        volumePoints: [],
        fadeInFrames: 0,
        fadeOutFrames: 0,
        grade,
      },
    ],
  }
}

/** First frame of the finished picture, rendered by the code of the export. */
async function renderedFrame(server, project) {
  const response = await fetch(`${server.baseUrl}/api/editor/preview`, {
    method: 'POST',
    headers: { cookie: `upai_session=${server.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ project, mode: 'quality', fromFrame: 0, toFrame: 6, titles: [] }),
  })

  assert(response.ok, `The render answered ${String(response.status)}`)

  const file = path.join(server.storageRoot, 'film-piece.mp4')

  await fs.writeFile(file, Buffer.from(await response.arrayBuffer()))

  const args = ['-loglevel', 'error', '-i', file, '-frames:v', '1', '-f', 'image2pipe']
  const { stdout, status } = spawnSync('ffmpeg', [...args, '-c:v', 'png', '-'], {
    maxBuffer: 64 * 1024 * 1024,
  })

  assert(status === 0, 'The rendered piece could not be read')

  return stdout
}

async function cellsOf(picture) {
  const { data } = await sharp(picture)
    .removeAlpha()
    .resize(GRID, GRID, { fit: 'fill', kernel: 'cubic' })
    .raw()
    .toBuffer({ resolveWithObject: true })

  return [...data]
}

/** Average step between two neighbors. It tells how much grain a picture has. */
async function roughness(picture) {
  const { data, info } = await sharp(picture)
    .removeAlpha()
    .extract({ left: 420, top: 470, width: 400, height: 60 })
    .raw()
    .toBuffer({ resolveWithObject: true })
  let sum = 0

  for (let index = info.channels; index < data.length; index += 1) {
    sum += Math.abs(data[index] - data[index - info.channels])
  }

  return sum / data.length
}

async function canvasPicture(driver) {
  const url = await driver.evaluate(
    `document.querySelector('[data-editor-canvas]')?.toDataURL('image/png') ?? null`,
  )

  assert(url !== null, 'The Timeline has no player')

  return Buffer.from(url.split(',')[1], 'base64')
}

async function openProject(context, project) {
  const { driver, server } = context

  await server.api(`/api/editor/projects/${project.id}`, {
    method: 'PUT',
    body: JSON.stringify(project),
  })

  // The finished picture would replace the live one, and this case is about the live one.
  const memory = JSON.stringify({ state: { mode: 'performance', isEnabled: false }, version: 0 })

  await driver.evaluate(
    `localStorage.setItem('${STORAGE_KEYS.editorPreview}', ${JSON.stringify(memory)})`,
  )
  await driver.navigate(`${server.baseUrl}/?tab=timeline`)
  await driver.waitFor(`window.__e2e.exists('[data-editor-canvas]')`, WAIT_MS, 'the player')
}

/** The shared browser has no WebGL, so the Timeline gets one of its own. */
async function withWebglBrowser(context, run) {
  const { server, width, height } = context
  const browser = await startBrowser(width, height, {
    chromeFlags: WEBGL_CHROME_FLAGS,
    forceLaunch: true,
    appUrl: server.baseUrl,
  })

  try {
    await run({ ...context, driver: browser.driver })
  } finally {
    await stopBrowser(browser)
  }
}

function filmCase(context) {
  return withWebglBrowser(context, compareFilm)
}

async function compareFilm(context) {
  const { driver, server } = context
  const upload = await uploadFile(server, {
    name: `e2e-film-${String(Date.now())}.png`,
    type: 'image/png',
    bytes: await scene(),
  })
  const project = projectOf(upload, FILM)

  try {
    await openApp(context)

    const rendered = await renderedFrame(server, project)
    const wanted = await cellsOf(rendered)
    const wantedGrain = await roughness(rendered)

    await openProject(context, project)

    const deadline = Date.now() + WAIT_MS
    let gap = 255
    let largest = 255
    let grain = 0

    // The engine and the color table load after the first draw.
    while (Date.now() < deadline && (largest > CELL_GAP || gap > PICTURE_GAP)) {
      const live = await sharp(await canvasPicture(driver))
        .resize(SIZE.width, SIZE.height, { fit: 'fill' })
        .png()
        .toBuffer()
      const gaps = (await cellsOf(live)).map((value, index) => {
        return Math.abs(value - wanted[index])
      })

      largest = Math.max(...gaps)
      gap = gaps.reduce((sum, value) => sum + value, 0) / gaps.length
      grain = await roughness(live)
      await fs.writeFile(path.join(server.storageRoot, 'film-live.png'), live)
      await new Promise((resolve) => setTimeout(resolve, 250))
    }

    console.log(
      `# film gap ${gap.toFixed(2)} largest ${String(largest)} grain ${grain.toFixed(2)} of ${wantedGrain.toFixed(2)} in ${server.storageRoot}`,
    )
    assert(
      largest <= CELL_GAP && gap <= PICTURE_GAP,
      `The live picture differs from the export by ${gap.toFixed(2)}, at most ${String(largest)}`,
    )
    assert(
      grain > wantedGrain * 0.6 && grain < wantedGrain * 1.6,
      `The live grain is ${grain.toFixed(2)}, the one of the export ${wantedGrain.toFixed(2)}`,
    )
  } finally {
    await server.api(`/api/editor/projects/${project.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export const widths = [1440, 2560]

export const globs = [
  'src/core/grade/**',
  'src/core/editor/**',
  'src/features/editor/preview/**',
  'src/server/editor/**',
  'src/server/tools/grade/**',
]

export const timelineGradeCases = [{ name: 'timeline/grade-film', run: filmCase }]
