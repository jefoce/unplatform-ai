import fs from 'node:fs/promises'
import path from 'node:path'

import { gotoTab, openApp } from '../lib/dom.mjs'
import { seedImage } from '../lib/server.mjs'

async function deleteRecord(server, id) {
  await server.api(`/api/images/${id}`, { method: 'DELETE' }).catch(() => null)
}

async function missingImage(context) {
  const { driver, server } = context
  const record = await seedImage(server, `e2e missing image ${String(Date.now())}`)

  try {
    const output = record.outputs[0]

    if (output === undefined) {
      throw new Error('The seeded image has no output')
    }

    const file = path.join(server.storageRoot, 'images', path.basename(output.file))

    await fs.rm(file)

    await openApp(context)
    await gotoTab(driver, 'Image')
    await driver.waitFor(
      `window.__e2e.exists('#history-item-${output.id}')`,
      10_000,
      'the seeded card',
    )
    await driver.waitFor(
      `(() => {
        const card = document.querySelector('#history-item-${output.id}')
        return card !== null && card.querySelector('img') === null
      })()`,
      10_000,
      'the failed thumb',
    )

    const state = await driver.evaluate(`(() => {
      const card = document.querySelector('#history-item-${output.id}')
      const cover = card === null ? null : card.querySelector('[data-media-placeholder]')
      return {
        hasCover: cover !== null,
        hasImage: card !== null && card.querySelector('img') !== null,
        hint: cover === null ? null : cover.getAttribute('title'),
      }
    })()`)

    if (!state.hasCover) {
      throw new Error('The missing image shows no placeholder')
    }

    if (state.hasImage) {
      throw new Error('The missing image still renders an img')
    }

    if (state.hint !== "Can't load") {
      throw new Error(`The placeholder hint is ${JSON.stringify(state.hint)}`)
    }

    console.log(`missing-image: ${JSON.stringify(state)}`)
  } finally {
    await deleteRecord(server, record.id)
  }
}

export const widths = [1440]

export const globs = ['src/features/history/**']

export const missingImageCases = [
  {
    name: 'missing-image/placeholder',
    run: missingImage,
    needsSeed: false,
    fresh: true,
  },
]
