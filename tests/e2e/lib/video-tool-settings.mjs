/**
 * Fails when a video tool settings trigger is squeezed, clipped or outside the sidebar.
 */
export async function assertVideoToolSettingsFit(driver, label) {
  const fit = await driver.evaluate(`(() => {
    const root = window.__e2e.all('[data-video-tool-settings]').find((node) => node.getClientRects().length > 0)
    if (root === undefined) return null
    const sidebar = root.closest('[data-video-tool-mode]') ?? root
    const sidebarRect = sidebar.getBoundingClientRect()
    const rootRect = root.getBoundingClientRect()
    const triggers = [...root.querySelectorAll('button[aria-haspopup="dialog"]')].filter((node) => {
      return node.getClientRects().length > 0
    }).map((node) => {
      const triggerRect = node.getBoundingClientRect()
      const text = node.querySelector('span.truncate')
      const textRect = text === null ? null : text.getBoundingClientRect()
      const chevron = [...node.querySelectorAll('svg')].at(-1) ?? null
      const chevronRect = chevron === null ? null : chevron.getBoundingClientRect()
      return {
        ariaLabel: node.getAttribute('aria-label') ?? '',
        width: triggerRect.width,
        left: triggerRect.left,
        right: triggerRect.right,
        top: triggerRect.top,
        bottom: triggerRect.bottom,
        hasTruncateLabel: text !== null && text.className.includes('min-w-0') && text.className.includes('truncate'),
        labelText: text === null ? null : (text.textContent ?? ''),
        labelScrollWidth: text === null ? null : text.scrollWidth,
        labelClientWidth: text === null ? null : text.clientWidth,
        labelLeft: textRect === null ? null : textRect.left,
        labelRight: textRect === null ? null : textRect.right,
        labelTop: textRect === null ? null : textRect.top,
        labelBottom: textRect === null ? null : textRect.bottom,
        chevronWidth: chevronRect === null ? 0 : chevronRect.width,
        chevronLeft: chevronRect === null ? null : chevronRect.left,
        chevronRight: chevronRect === null ? null : chevronRect.right,
      }
    })
    return {
      scrollWidth: root.scrollWidth,
      clientWidth: root.clientWidth,
      left: rootRect.left,
      right: rootRect.right,
      sidebarLeft: sidebarRect.left,
      sidebarRight: sidebarRect.right,
      triggers,
    }
  })()`)

  if (fit === null) {
    throw new Error(`No visible video tool settings row for ${label}`)
  }

  if (fit.triggers.length === 0) {
    throw new Error(`No video tool settings triggers for ${label}`)
  }

  if (fit.scrollWidth > fit.clientWidth + 1) {
    throw new Error(
      `The video tool settings row overflows by ${String(fit.scrollWidth - fit.clientWidth)}px for ${label}`,
    )
  }

  if (fit.left < fit.sidebarLeft - 1 || fit.right > fit.sidebarRight + 1) {
    throw new Error(
      `The video tool settings row ${String(fit.left)}-${String(fit.right)} sits outside the sidebar ${String(fit.sidebarLeft)}-${String(fit.sidebarRight)} for ${label}`,
    )
  }

  for (const trigger of fit.triggers) {
    if (trigger.width < 80) {
      throw new Error(
        `The ${trigger.ariaLabel} trigger is ${String(trigger.width)}px wide for ${label}`,
      )
    }

    if (trigger.left < fit.sidebarLeft - 1 || trigger.right > fit.sidebarRight + 1) {
      throw new Error(
        `The ${trigger.ariaLabel} trigger ${String(trigger.left)}-${String(trigger.right)} sits outside the sidebar ${String(fit.sidebarLeft)}-${String(fit.sidebarRight)} for ${label}`,
      )
    }

    if (!trigger.hasTruncateLabel) {
      throw new Error(
        `The ${trigger.ariaLabel} trigger label is not a min-w-0 truncate span for ${label}`,
      )
    }

    if (
      trigger.labelScrollWidth === null ||
      trigger.labelClientWidth === null ||
      trigger.labelScrollWidth > trigger.labelClientWidth + 1
    ) {
      throw new Error(
        `The ${trigger.ariaLabel} trigger label ${JSON.stringify(trigger.labelText)} is truncated (${String(trigger.labelScrollWidth)} > ${String(trigger.labelClientWidth)}) for ${label}`,
      )
    }

    if (
      trigger.labelLeft < trigger.left - 1 ||
      trigger.labelRight > trigger.right + 1 ||
      trigger.labelTop < trigger.top - 1 ||
      trigger.labelBottom > trigger.bottom + 1
    ) {
      throw new Error(
        `The ${trigger.ariaLabel} trigger label sits outside the trigger for ${label}`,
      )
    }

    if (
      trigger.chevronWidth <= 0 ||
      trigger.chevronLeft < trigger.left - 1 ||
      trigger.chevronRight > trigger.right + 1
    ) {
      throw new Error(`The ${trigger.ariaLabel} trigger chevron is clipped for ${label}`)
    }
  }
}
