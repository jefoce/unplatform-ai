/**
 * Reports why the app did not mount on a fresh target.
 * The probe runs on the page, the formatter stays pure for unit tests.
 */
export const BOOT_STATE_EXPRESSION = `(async () => {
  const textOf = (node) => {
    if (node === null) {
      return null
    }
    const text = (node.innerText || node.textContent || '').replace(/\\s+/g, ' ').trim()
    return text.length > 0 ? text.slice(0, 180) : null
  }
  const isVisible = (node) => {
    if (node === null) {
      return false
    }
    const rect = node.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }
  const firstVisible = (selector) => {
    for (const node of document.querySelectorAll(selector)) {
      if (isVisible(node)) {
        return node
      }
    }
    return null
  }
  const lastVisible = (selector) => {
    const nodes = [...document.querySelectorAll(selector)].filter(isVisible)
    return nodes.length > 0 ? nodes[nodes.length - 1] : null
  }

  const health = await (async () => {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 1500)
      const response = await fetch('/api/health', { cache: 'no-store', signal: controller.signal })
      clearTimeout(timer)
      if (!response.ok) {
        return { status: response.status }
      }
      const body = await response.json()
      return { status: response.status, ready: body.ready === true, demo: body.demo === true }
    } catch (error) {
      return { error: String(error && error.message ? error.message : error) }
    }
  })()

  const errorNode = firstVisible('[data-error-report]')
  const overlayNode = lastVisible('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper], [data-sonner-toast], [data-sonner-toaster] [data-sonner-toast]')
  const reconnectNode = firstVisible('[role="status"]')
  const bodyText = document.body === null ? '' : (document.body.innerText || '')
  const studioNode = document.querySelector('main[data-landmark="studio-main"]')
  const path = location.pathname

  let screen = 'unknown'
  let screenNode = null

  if (location.href === 'about:blank' || location.origin === 'null') {
    screen = 'blank'
  } else if (errorNode !== null) {
    screen = 'error'
    screenNode = errorNode
  } else if (overlayNode !== null) {
    screen = 'overlay'
    screenNode = overlayNode
  } else if (reconnectNode !== null && (textOf(reconnectNode) || '').startsWith('Reconnecting')) {
    screen = 'reconnecting'
    screenNode = reconnectNode
  } else if (path.indexOf('/session/required') === 0 || bodyText.indexOf('Session required') >= 0) {
    screen = 'session-required'
    screenNode = document.querySelector('main')
  } else if (path.indexOf('/session') === 0 || bodyText.indexOf('Starting...') >= 0) {
    screen = 'session'
    screenNode = document.querySelector('main')
  } else if (studioNode !== null) {
    screen = 'studio'
    screenNode = studioNode
  } else if (document.readyState !== 'complete' || bodyText.trim().length === 0) {
    screen = 'loading'
    screenNode = document.body
  }

  return {
    screen,
    screenText: textOf(screenNode),
    readyState: document.readyState,
    url: location.href,
    origin: location.origin,
    overlay: overlayNode === null ? null : overlayNode.getAttribute('role') || overlayNode.tagName.toLowerCase(),
    health,
  }
})()`

function formatHealth(health) {
  if (health === null || health === undefined) {
    return 'none'
  }

  if (health.error !== undefined) {
    return `error:${health.error}`
  }

  if (health.status !== 200) {
    return `status=${String(health.status)}`
  }

  return `ready=${String(health.ready)} demo=${String(health.demo)}`
}

/**
 * One line for the FAIL line and for mount errors.
 * Keeps the order stable so logs compare and tests can match.
 */
export function formatBootState(state) {
  if (state === null || state === undefined) {
    return 'boot probe unavailable'
  }

  if (state.error !== undefined) {
    return `boot probe failed: ${state.error}`
  }

  const parts = [
    `screen=${state.screen}`,
    `ready=${state.readyState}`,
    `url=${state.url}`,
    `health=${formatHealth(state.health)}`,
  ]

  if (state.overlay) {
    parts.push(`overlay=${state.overlay}`)
  }

  if (state.screenText) {
    parts.push(`text=${JSON.stringify(state.screenText)}`)
  }

  return `boot ${parts.join(' ')}`
}

export async function probeBootState(driver) {
  try {
    return await driver.evaluate(BOOT_STATE_EXPRESSION, 5_000)
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export async function describeBootState(driver) {
  return formatBootState(await probeBootState(driver))
}
