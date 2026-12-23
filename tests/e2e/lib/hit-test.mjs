const DEFAULT_GRID = 5

/**
 * Asserts every point of a centered N x N grid over a control's rect is hit by
 * the control, its descendants or its direct control wrapper.
 * Fails with the covering element tag, class and stacking info at each point.
 */
export async function assertFullyHittable(driver, selector, options = {}) {
  const resolved = typeof options === 'number' ? { grid: options } : options
  const { grid = DEFAULT_GRID, index = 0, label = selector } = resolved

  if (!Number.isInteger(grid) || grid < 2) {
    throw new Error(`assertFullyHittable needs a whole grid of at least 2, got ${String(grid)}`)
  }

  const result = await driver.evaluate(`(() => {
    const selector = ${JSON.stringify(selector)}
    const grid = ${String(grid)}
    const index = ${String(index)}
    const isVisible = (node) => {
      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return false
      if (node.closest('[inert]') !== null) return false
      const style = getComputedStyle(node)
      return style.display !== 'none' && style.visibility !== 'hidden'
    }
    const describe = (node) => {
      if (node === null) return null
      const style = getComputedStyle(node)
      const box = node.getBoundingClientRect()
      const parent = node.parentElement
      const parentStyle = parent === null ? null : getComputedStyle(parent)
      return {
        tag: node.tagName.toLowerCase(),
        id: node.id,
        className: typeof node.className === 'string' ? node.className : '',
        zIndex: style.zIndex,
        position: style.position,
        pointerEvents: style.pointerEvents,
        opacity: style.opacity,
        rect: { left: box.left, top: box.top, width: box.width, height: box.height },
        parent: parent === null ? null : {
          tag: parent.tagName.toLowerCase(),
          id: parent.id,
          className: typeof parent.className === 'string' ? parent.className : '',
          zIndex: parentStyle.zIndex,
          position: parentStyle.position,
          pointerEvents: parentStyle.pointerEvents,
          opacity: parentStyle.opacity,
        },
      }
    }
    const nodes = [...document.querySelectorAll(selector)].filter(isVisible)
    const target = nodes[index]
    if (target === undefined) {
      return { missing: true, count: nodes.length }
    }
    const rect = target.getBoundingClientRect()
    const isHit = (hit) => {
      if (hit === null) return false
      if (hit === target || target.contains(hit)) return true
      return hit === target.parentElement
    }
    const failures = []
    for (let row = 0; row < grid; row += 1) {
      for (let col = 0; col < grid; col += 1) {
        const fx = (col + 0.5) / grid
        const fy = (row + 0.5) / grid
        const x = rect.left + rect.width * fx
        const y = rect.top + rect.height * fy
        const hit = document.elementFromPoint(x, y)
        if (!isHit(hit)) {
          failures.push({
            col,
            row,
            fx,
            fy,
            x,
            y,
            hit: describe(hit),
          })
        }
      }
    }
    return {
      total: grid * grid,
      failures,
      target: describe(target),
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    }
  })()`)

  if (result.missing) {
    throw new Error(
      `${label}: no visible element for ${selector} at index ${String(index)} (found ${String(result.count)})`,
    )
  }

  if (result.failures.length > 0) {
    const lines = result.failures.map((entry) => {
      const hit = entry.hit
      if (hit === null) {
        return `  grid(${String(entry.col)},${String(entry.row)}) at (${entry.x.toFixed(1)},${entry.y.toFixed(1)}) -> null`
      }
      const parent =
        hit.parent === null
          ? ''
          : ` parent=${hit.parent.tag}${hit.parent.id === '' ? '' : `#${hit.parent.id}`} class="${hit.parent.className}" z=${hit.parent.zIndex} pe=${hit.parent.pointerEvents} opacity=${hit.parent.opacity}`
      return `  grid(${String(entry.col)},${String(entry.row)}) ${(entry.fx * 100).toFixed(0)}%,${(entry.fy * 100).toFixed(0)}% at (${entry.x.toFixed(1)},${entry.y.toFixed(1)}) -> ${hit.tag}${hit.id === '' ? '' : `#${hit.id}`} class="${hit.className}" z=${hit.zIndex} pos=${hit.position} pe=${hit.pointerEvents} opacity=${hit.opacity}${parent}`
    })
    const target = result.target
    const first = result.failures[0].hit
    const firstLabel =
      first === null
        ? 'null'
        : `${first.tag}${first.id === '' ? '' : `#${first.id}`} class="${first.className}" z=${first.zIndex}`
    throw new Error(
      `${label}: ${String(result.failures.length)}/${String(result.total)} points covered on ${selector}[${String(index)}] target=${target.tag}${target.id === '' ? '' : `#${target.id}`} rect=(${result.rect.left.toFixed(1)},${result.rect.top.toFixed(1)} ${result.rect.width.toFixed(1)}x${result.rect.height.toFixed(1)}). First cover: ${firstLabel}\n${lines.join('\n')}`,
    )
  }

  return result
}
