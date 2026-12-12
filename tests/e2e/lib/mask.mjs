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

/**
 * Picks a ready custom image model by its visible name.
 */
export async function selectCustomImageModel(driver, name) {
  const match = `node.innerText.includes('CU1') && node.innerText.includes(${JSON.stringify(name)})`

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
