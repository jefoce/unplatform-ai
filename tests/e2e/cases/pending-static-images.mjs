import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import {
  assertGlowInsideCard,
  assertStaticPendingLayers,
  readPendingLayers,
} from '../lib/pending-layers.mjs'
import { createImageRecord } from '../lib/server.mjs'

const WAIT_MS = 30_000

async function pendingStaticImagesCase(context) {
  const { driver, server } = context
  const startedAt = Date.now()
  const created = await createImageRecord(server, `e2e pending static ${String(startedAt)}`)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists('[data-pending-effect] .pending-ring')`,
      WAIT_MS,
      'the pending ring',
    )
    await driver.evaluate(`new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))
    })`)

    const layers = await readPendingLayers(driver, '[data-pending-effect]')

    assertStaticPendingLayers(layers, 'motion/pending-static-images')
    await assertGlowInsideCard(driver, '[data-pending-effect]', 'motion/pending-static-images')

    const active = layers.filter((layer) => layer.toneIsActive)

    for (const kind of ['glow', 'ring', 'halo']) {
      const found = active.some((layer) => {
        return layer.layer === kind && layer.width > 1 && layer.height > 1 && layer.opacity > 0
      })

      if (!found) {
        throw new Error(`No visible ${kind} layer in the active pending tone`)
      }
    }

    const hasSpin = layers.some((layer) => {
      return layer.layer !== 'glow' && layer.animationName.includes('pending-ring-spin')
    })
    const hasBreathe = layers.some((layer) => {
      return layer.layer === 'glow' && layer.animationName.includes('pending-breathe')
    })

    if (!hasSpin || !hasBreathe) {
      throw new Error('The pending layer animations are missing')
    }
  } finally {
    await server.api(`/api/images/${created.id}`, { method: 'DELETE' }).catch(() => {
      return null
    })
  }
}

export const widths = [1440, 2560]

export const globs = ['src/features/history/status/**', 'src/app/globals.css']

export const pendingStaticImagesCases = [
  {
    name: 'motion/pending-static-images',
    run: pendingStaticImagesCase,
    serverEnv: { E2E_SUBMIT_GRACE_MS: '20000' },
  },
]
