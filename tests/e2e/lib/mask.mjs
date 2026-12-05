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
 * Opens the mask media picker once the Mask control can take the click.
 */
export async function openMaskPicker(driver) {
  await driver.waitFor(
    `(() => {
      const nodes = [...document.querySelectorAll('[aria-label="Mask"]')]
      const button = nodes.find((node) => node.getClientRects().length > 0)
      return button !== undefined && !button.disabled
    })()`,
    MODEL_WAIT_MS,
    'the enabled Mask control',
  )
  await driver.clickLabel('Mask')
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
