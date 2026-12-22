const MODEL_WAIT_MS = 30_000

/**
 * Picks the local SDXL image model, the one that offers the mask tool.
 */
export async function selectLocalImageModel(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('CU1') && node.innerText.includes('SDXL Image (local)'))`,
    MODEL_WAIT_MS,
    'the custom image model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('CU1') && node.innerText.includes('SDXL Image (local)'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No custom image model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the model picker to close',
  )
}

/**
 * Picks the local image model that offers only brush and eraser.
 */
export async function selectMaskToolsImageModel(driver) {
  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => node.innerText.includes('CU1') && node.innerText.includes('Mask Tools Image (local)'))`,
    MODEL_WAIT_MS,
    'the restricted custom image model row',
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => node.innerText.includes('CU1') && node.innerText.includes('Mask Tools Image (local)'))
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No restricted custom image model row')
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the model picker to close',
  )
}

async function selectCustomRow(driver, params) {
  const { name, badge } = params
  const match = `node.innerText.includes(${JSON.stringify(badge)}) && node.innerText.includes(${JSON.stringify(name)})`

  await driver.click('[data-image-prompt-bar] [data-model-chip]')
  await driver.waitFor(
    `window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the image model picker',
  )
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => ${match})`,
    MODEL_WAIT_MS,
    `the ${name} custom image model row`,
  )

  const selected = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => ${match})
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!selected) {
    throw new Error(`No ${name} custom image model row`)
  }

  await driver.waitFor(
    `!window.__e2e.exists('[aria-label="Search models"]')`,
    MODEL_WAIT_MS,
    'the model picker to close',
  )
}

/**
 * Picks a ready custom image model by its visible name.
 */
export async function selectCustomImageModel(driver, name) {
  await selectCustomRow(driver, { name, badge: 'CU1' })
}

/**
 * Picks a stale custom image model so the bar can prove it stays runnable.
 */
export async function selectStaleCustomImageModel(driver, name) {
  await selectCustomRow(driver, { name, badge: 'CU2' })
}

/**
 * Picks the local image model that takes no references.
 */
export async function selectNoRefsImageModel(driver) {
  await selectCustomImageModel(driver, 'No Refs Image (local)')
}

/**
 * Picks the local image model whose reference limit is all reserved slots.
 */
export async function selectReservedRefsImageModel(driver) {
  await selectCustomImageModel(driver, 'Reserved Refs Image (local)')
}

/**
 * Opens the mask media picker and waits for its surface.
 * The click and the enabled check share one evaluate, so a re-render between
 * them cannot leave the picker closed.
 */
export async function openMaskPicker(driver) {
  await driver.waitFor(
    `(() => {
      if (document.querySelector('[aria-label="Close picker"]') !== null) {
        return true
      }
      const nodes = [...document.querySelectorAll('[aria-label="Mask"]')]
      const button = nodes.find((node) => node.getClientRects().length > 0)
      if (button === undefined || button.disabled) {
        return false
      }
      button.click()
      return false
    })()`,
    MODEL_WAIT_MS,
    'the mask media picker',
  )
}

/**
 * Picks the first generation tile as the mask primary.
 */
export async function clickFirstGeneration(driver) {
  const clicked = await driver.evaluate(`(() => {
    const button = window.__e2e.all('button').find((node) => {
      return (node.getAttribute('aria-label') ?? '').startsWith('Use ')
    })
    if (button === undefined) return false
    button.click()
    return true
  })()`)

  if (!clicked) {
    throw new Error('No generation tile in the picker')
  }
}

const MASK_EDITOR = '[data-mask-editor]'
const CANVAS = '[data-mask-canvas]'

const sleep = (ms) => {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Paints one committed brush stroke on the mask stage.
 */
export async function paintMaskStroke(driver) {
  await driver.clickText('Brush')

  // The dialog content gets pointer-events only after its layer effects run.
  await driver.waitFor(
    `(() => {
      const rect = window.__e2e.rect(${JSON.stringify(CANVAS)})
      if (rect === null || rect.width < 50 || rect.height < 50) return false
      const hit = document.elementFromPoint(rect.x + rect.width * 0.3, rect.y + rect.height * 0.3)
      return hit !== null && hit.getAttribute('aria-label') === 'Mask canvas input'
    })()`,
    MODEL_WAIT_MS,
    'the mask canvas to take pointer input',
  )

  const rect = await driver.evaluate(`window.__e2e.rect(${JSON.stringify(CANVAS)})`)

  if (rect === null || rect.width < 50 || rect.height < 50) {
    throw new Error(`The mask canvas rect is ${JSON.stringify(rect)}`)
  }

  const before = await driver.evaluate(
    `document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''`,
  )

  const startX = rect.x + rect.width * 0.3
  const startY = rect.y + rect.height * 0.3
  const endX = startX + rect.width * 0.2

  await driver.send('Page.bringToFront')
  await driver.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: startX, y: startY })
  await driver.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })

  for (let step = 1; step <= 20; step += 1) {
    await driver.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + ((endX - startX) * step) / 20,
      y: startY,
      button: 'left',
      buttons: 1,
    })
    await sleep(20)
  }

  await driver.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: endX,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })

  await driver.waitFor(
    `(() => {
      const value = document.querySelector(${JSON.stringify(CANVAS)})?.dataset.maskSignature ?? ''
      return value !== 'empty' && value !== ${JSON.stringify(before)}
    })()`,
    MODEL_WAIT_MS,
    'the committed mask stroke',
  )
}

/**
 * Applies the open mask editor and waits for it to close.
 * Apply stays disabled until the loaded areas are ready, so a fast click must wait.
 */
export async function applyMaskEditor(driver) {
  await driver.waitFor(
    `(() => {
      const nodes = window.__e2e.all('button').filter((node) => {
        return node.innerText.trim() === 'Apply'
      })
      const button = nodes.find((node) => {
        return node.getClientRects().length > 0
      }) ?? nodes[0]
      return button !== undefined && button.disabled === false
    })()`,
    MODEL_WAIT_MS,
    'the enabled Apply button',
  )
  await driver.clickText('Apply')
  await driver.waitFor(
    `!window.__e2e.exists(${JSON.stringify(MASK_EDITOR)})`,
    MODEL_WAIT_MS,
    'the mask editor to close after Apply',
  )
  await driver.waitForIdle()
}

/**
 * One run attached to the source that carries the mask.
 * Throws when the run becomes its own card instead.
 */
export async function waitForMaskedRun(params) {
  const { server, sourceId, known, readPage } = params
  const deadline = Date.now() + MODEL_WAIT_MS

  while (Date.now() < deadline) {
    const page = await readPage()
    const run = (page.items ?? []).find((record) => {
      return record.attachedTo?.recordId === sourceId && !known.has(record.id)
    })

    if (run !== undefined) {
      const full = await server.api(`/api/images/${run.id}`)

      if ((full.input?.masks?.length ?? 0) > 0) {
        return run
      }
    }

    await sleep(100)
  }

  throw new Error('No new mask run attached to the source')
}
