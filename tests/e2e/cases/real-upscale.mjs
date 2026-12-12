import { gotoTab, openApp, setView } from '../lib/dom.mjs'
import { installedModelsDir, seedImage } from '../lib/server.mjs'

// A small 2x real-engine run on a warm host. Re-measure on a slower machine.
export const REAL_UPSCALE_BUDGET_MS = 180_000

const DEFAULT_WAIT_MS = 30_000

function tileOf(outputId) {
  return `#history-item-${outputId}`
}

async function chooseUpscale(driver) {
  const result = await driver.evaluate(`(() => {
    const item = [...document.querySelectorAll('[data-tools-menu] [role="menuitem"]')].find((node) => node.innerText.trim() === 'Upscale')
    if (item === undefined) return { found: false }
    if (item.disabled) return { found: true, disabled: true, text: item.innerText }
    item.click()
    return { found: true, clicked: true }
  })()`)

  if (!result.clicked) {
    throw new Error(`Upscale menu item not usable: ${JSON.stringify(result)}`)
  }
}

function pickTargetScript(target) {
  return `(() => {
    const node = [...document.querySelectorAll('[data-upscale-popover] [role="radio"]')].find((entry) => entry.innerText.trim().startsWith(${JSON.stringify(target)}))
    if (node === undefined) return false
    node.click()
    return true
  })()`
}

async function realUpscaleCase(context) {
  const { driver, server, width } = context
  const record = await seedImage(server, `e2e real upscale ${String(Date.now())}`)
  const output = record.outputs.find((entry) => {
    return entry.status === 'saved'
  })

  if (output === undefined) {
    throw new Error('The seeded image has no saved output')
  }

  const tile = tileOf(output.id)

  try {
    await openApp(context)
    await gotoTab(driver, 'Image')
    await setView(driver, 'Grid')
    await driver.waitFor(
      `window.__e2e.exists(${JSON.stringify(tile)})`,
      DEFAULT_WAIT_MS,
      'the seeded image tile',
    )

    await driver.click(`${tile} [role="button"]`)
    await driver.waitFor(
      `window.__e2e.exists('[aria-label="Tools"]')`,
      DEFAULT_WAIT_MS,
      'the Tools pill',
    )

    await driver.clickLabel('Tools')
    await driver.waitFor(
      `window.__e2e.exists('[data-tools-menu]')`,
      DEFAULT_WAIT_MS,
      'the Tools menu',
    )

    await chooseUpscale(driver)

    await driver.waitFor(
      `window.__e2e.exists('[data-upscale-popover]')`,
      DEFAULT_WAIT_MS,
      'the upscale popover',
    )

    const picked = await driver.evaluate(pickTargetScript('2x'))

    if (!picked) {
      throw new Error('The 2x target is missing')
    }

    await driver.waitFor(
      `(() => {
        const button = [...document.querySelectorAll('[data-upscale-popover] button')].find((node) => node.innerText.trim() === 'Upscale')
        return button !== undefined && !button.disabled
      })()`,
      DEFAULT_WAIT_MS,
      'an enabled Upscale button',
    )

    const startedAt = Date.now()

    await driver.click('[data-upscale-popover] [data-upscale-run]')
    await driver.waitFor(
      `(() => {
        const badge = document.querySelector(${JSON.stringify(`${tile} [data-edit-badge]`)})
        return badge !== null && badge.innerText.trim() === '2'
      })()`,
      REAL_UPSCALE_BUDGET_MS,
      'the real upscale to finish',
    )

    const elapsedMs = Date.now() - startedAt

    if (elapsedMs > REAL_UPSCALE_BUDGET_MS) {
      throw new Error(`The real upscale took ${String(elapsedMs)} ms, over the budget`)
    }

    const stack = await server.api(`/api/edits/${record.id}`)
    const cover = stack.versions.find((entry) => {
      return entry.id === stack.coverId
    })

    if (cover === undefined || cover.label !== 'Upscale 2x') {
      throw new Error(`The stack cover is ${JSON.stringify(cover)}`)
    }

    if (cover.width !== output.width * 2 || cover.height !== output.height * 2) {
      throw new Error(`The upscaled size is ${String(cover.width)}x${String(cover.height)}`)
    }

    console.log(
      `real upscale ${String(width)}: ${String(elapsedMs)} ms, cover ${String(cover.width)}x${String(cover.height)}`,
    )
  } finally {
    await server.api(`/api/images/${record.id}`, { method: 'DELETE' }).catch(() => null)
  }
}

export function realUpscaleCasesFor(isEnabled) {
  if (!isEnabled) {
    return []
  }

  return [
    {
      name: 'real-upscale',
      run: realUpscaleCase,
      serverEnv: { UPSCALE_MOCK: null, UNPLATFORM_MODELS_DIR: installedModelsDir() },
    },
  ]
}

export const realUpscaleCases = realUpscaleCasesFor(process.env.E2E_REAL_UPSCALE === '1')
