import fs from 'node:fs/promises'

import { captureDpr2, dropFile, gotoTab, openApp, resetLocal } from '../lib/dom.mjs'
import { STORAGE_KEYS } from '../lib/storage-keys.mjs'

const WAIT_MS = 30_000
const HEIC_BASE64 = (
  await fs.readFile(new URL('../../fixtures/media/sample-heic-p3.heic', import.meta.url))
).toString('base64')

async function heicDropReferenceCase(context) {
  const { driver, width, height } = context

  await openApp(context)
  await resetLocal(driver, [STORAGE_KEYS.videoDraft])
  await gotoTab(driver, 'Video')
  await driver.clickText('References')
  await driver.waitFor(
    `window.__e2e.exists('[data-references-box]')`,
    WAIT_MS,
    'the video references box',
  )
  await dropFile(driver, 'IMG_0001.HEIC', 'image/heic', HEIC_BASE64)
  await driver.waitFor(
    `window.__e2e.all('[data-references-box] [data-reference-id]').length === 1`,
    WAIT_MS,
    'the dropped HEIC reference',
  )
  await driver.waitFor(
    `(() => {
      const image = document.querySelector('[data-references-box] [data-reference-id] img')
      return image !== null && image.complete && image.naturalWidth > 0
    })()`,
    WAIT_MS,
    'the HEIC reference thumbnail',
  )
  await captureDpr2({ driver, width, height, name: `heic-drop-${String(width)}` })
}

export const widths = [1440]

export const globs = [
  'src/core/media/**',
  'src/server/uploads/**',
  'src/server/media/**',
  'src/server/services/upload-staged.ts',
]

export const heicDropCases = [
  {
    name: 'heic-drop/reference',
    run: heicDropReferenceCase,
    needsSeed: false,
    fresh: true,
  },
]
