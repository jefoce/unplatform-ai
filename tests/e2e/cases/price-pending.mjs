import { captureDpr2, gotoTab, openApp, selectOption, setPrompt } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const PROMPT = 'A quiet cabin above the fog at dawn'

const UNKNOWN_VIDEO_ESTIMATE = {
  estimatedUsd: null,
  listUsd: null,
  pricePerSec: null,
  priceSource: 'unknown',
  discount: 0,
  referenceSeconds: 0,
  isApproximate: false,
  isLearned: false,
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function activeActionScript() {
  return `(() => {
    return window.__e2e.all('[data-landmark="generate-action"]').find((node) => {
      return node.getClientRects().length > 0 && node.closest('[inert]') === null
    })
  })()`
}

async function waitForReady(driver, label) {
  await driver.waitFor(
    `(() => {
      const action = ${activeActionScript()}
      if (action === undefined) return false
      const container = action.closest('main[data-landmark="studio-main"]')
      const button = action.querySelector('button')
      const indicators = container ? container.querySelectorAll('[data-error-indicator]') : []
      return (
        button !== null &&
        !button.disabled &&
        button.getAttribute('aria-busy') !== 'true' &&
        action.querySelector('[data-price-final]') !== null &&
        indicators.length === 0
      )
    })()`,
    WAIT_MS,
    `the initial price for ${label}`,
  )
}

async function readState(driver) {
  return driver.evaluate(`(() => {
    const action = ${activeActionScript()}
    const container = action?.closest('main[data-landmark="studio-main"]') ?? null
    const button = action?.querySelector('button') ?? null
    const indicators = container ? [...container.querySelectorAll('[data-error-indicator]')] : []
    return {
      disabled: button ? button.disabled : null,
      busy: button?.getAttribute('aria-busy') ?? null,
      spinnerCount: action
        ? action.querySelectorAll('[role="status"][aria-label="Loading"]').length
        : 0,
      errorCount: indicators.length,
      errorLabels: indicators.map((node) => node.getAttribute('aria-label')),
      promptErrorCount: container ? container.querySelectorAll('[data-prompt-error]').length : 0,
      actionText: action?.textContent ?? '',
    }
  })()`)
}

function assertPending(state, label) {
  if (state.disabled !== true || state.busy !== 'true' || state.spinnerCount !== 1) {
    throw new Error(
      `${label}: pending Generate did not show only its spinner ${JSON.stringify(state)}`,
    )
  }

  if (
    state.errorCount !== 0 ||
    state.errorLabels.length !== 0 ||
    state.promptErrorCount !== 0 ||
    state.actionText.includes('Price unavailable')
  ) {
    throw new Error(
      `${label}: price warning appeared while the estimate was held ${JSON.stringify(state)}`,
    )
  }
}

function assertSettledFailure(state, label) {
  if (state.disabled !== true || state.busy === 'true' || state.spinnerCount !== 0) {
    throw new Error(
      `${label}: failed Generate is not disabled without a spinner ${JSON.stringify(state)}`,
    )
  }

  if (
    state.errorCount !== 1 ||
    !state.errorLabels.includes('1 errors') ||
    state.promptErrorCount !== 1 ||
    !state.actionText.includes('Price unavailable')
  ) {
    throw new Error(
      `${label}: price warning missing after the quote settled ${JSON.stringify(state)}`,
    )
  }
}

async function waitForHeld(held, label) {
  const deadline = Date.now() + WAIT_MS

  while (Date.now() < deadline) {
    if (held.length > 0) {
      return
    }

    await sleep(100)
  }

  throw new Error(`Timed out waiting for the ${label} estimate request`)
}

async function waitForLoaded(driver, label) {
  await driver.waitFor(
    `(() => {
      const action = ${activeActionScript()}
      if (action === undefined) return false
      const button = action.querySelector('button')
      if (button === null) return false
      return (
        button.disabled &&
        button.getAttribute('aria-busy') === 'true' &&
        action.querySelectorAll('[role="status"][aria-label="Loading"]').length === 1
      )
    })()`,
    WAIT_MS,
    `the loading spinner for ${label}`,
  )
}

async function waitForSettled(driver, label) {
  await driver.waitFor(
    `(() => {
      const action = ${activeActionScript()}
      if (action === undefined) return false
      const button = action.querySelector('button')
      if (button === null) return false
      return (
        button.disabled &&
        button.getAttribute('aria-busy') !== 'true' &&
        action.querySelectorAll('[role="status"][aria-label="Loading"]').length === 0
      )
    })()`,
    WAIT_MS,
    `the settled Generate state for ${label}`,
  )
}

async function runHeldEstimateCase(params) {
  const { context, label, urlPattern, trigger, settle } = params
  const { driver } = context
  const held = []
  const pathPart = urlPattern.replaceAll('*', '')
  let mode = 'hold'

  const offPaused = driver.on('Fetch.requestPaused', (event) => {
    if (!event.request.url.includes(pathPart)) {
      return
    }

    if (mode === 'hold') {
      held.push(event.requestId)
      return
    }

    void driver
      .send('Fetch.failRequest', { requestId: event.requestId, errorReason: 'Failed' })
      .catch(() => null)
  })

  await driver.send('Fetch.enable', {
    patterns: [{ urlPattern, requestStage: 'Request' }],
  })

  try {
    await trigger()
    await waitForHeld(held, label)
    await waitForLoaded(driver, label)

    const pendingState = await readState(driver)
    assertPending(pendingState, label)

    const shotPrefix = `price-pending-${label.replaceAll(' ', '-')}-${String(context.width)}`

    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: `${shotPrefix}-loading`,
    })

    mode = 'fail'
    await settle({ driver, requestIds: held })
    await waitForSettled(driver, label)

    const settledState = await readState(driver)
    assertSettledFailure(settledState, label)
    await captureDpr2({
      driver,
      width: context.width,
      height: context.height,
      name: `${shotPrefix}-settled`,
    })
  } finally {
    offPaused()

    for (const requestId of held) {
      await driver.send('Fetch.continueRequest', { requestId }).catch(() => null)
    }

    await driver.send('Fetch.disable').catch(() => null)
  }
}

async function selectVideoAspect(driver) {
  await driver.click('button[aria-label^="Aspect ratio "]')
  await driver.waitFor(
    `window.__e2e.all('button').some((node) => {
      return node.getClientRects().length > 0 && node.innerText.trim().startsWith('1:1')
    })`,
    WAIT_MS,
    'the 1:1 aspect ratio option',
  )

  const selected = await driver.evaluate(`(() => {
    const option = window.__e2e.all('button').find((node) => {
      return node.getClientRects().length > 0 && node.innerText.trim().startsWith('1:1')
    })
    if (option === undefined) return false
    option.click()
    return true
  })()`)

  if (!selected) {
    throw new Error('No 1:1 aspect ratio option')
  }
}

async function settleUnknownVideo(params) {
  const { driver, requestIds } = params
  const body = Buffer.from(JSON.stringify(UNKNOWN_VIDEO_ESTIMATE)).toString('base64')

  for (const requestId of requestIds) {
    await driver.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 200,
      responseHeaders: [{ name: 'content-type', value: 'application/json' }],
      body,
    })
  }
}

async function settleFailedImage(params) {
  const { driver, requestIds } = params
  const body = Buffer.from(JSON.stringify({ error: 'Estimate failed' })).toString('base64')

  for (const requestId of requestIds) {
    await driver.send('Fetch.fulfillRequest', {
      requestId,
      responseCode: 500,
      responseHeaders: [{ name: 'content-type', value: 'application/json' }],
      body,
    })
  }
}

async function videoPendingEstimateCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Video')
  await setPrompt(driver, PROMPT)
  await waitForReady(driver, 'video panel')
  await runHeldEstimateCase({
    context,
    label: 'video panel',
    urlPattern: '*/api/generations/estimate*',
    trigger: async () => {
      await selectVideoAspect(driver)
    },
    settle: settleUnknownVideo,
  })
}

async function imagePendingEstimateCase(context) {
  const { driver } = context

  await openApp(context)
  await gotoTab(driver, 'Image')
  await setPrompt(driver, PROMPT)
  await waitForReady(driver, 'image bar')
  await runHeldEstimateCase({
    context,
    label: 'image bar',
    urlPattern: '*/api/images/estimate*',
    trigger: async () => {
      await selectOption(driver, 'Resolution', '2K')
    },
    settle: settleFailedImage,
  })
}

export const widths = [1440, 2560]

export const globs = [
  'src/features/shared/use-submit-gate.ts',
  'src/features/shared/GenerateButton.tsx',
  'src/features/shared/generate-button-content.tsx',
  'src/features/shared/price-reason.ts',
  'src/features/generator/generate/use-panel-price.ts',
  'src/features/image-generator/use-image-estimate.ts',
]

export const pricePendingCases = [
  {
    name: 'pricing/pending-estimate-video',
    run: videoPendingEstimateCase,
    needsSeed: false,
    fresh: true,
  },
  {
    name: 'pricing/pending-estimate-image',
    run: imagePendingEstimateCase,
    needsSeed: false,
    fresh: true,
  },
]
