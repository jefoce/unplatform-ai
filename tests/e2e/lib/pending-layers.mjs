/**
 * Compact computed-style snapshot of every pending layer under the matched effects.
 */
export async function readPendingLayers(driver, effectSelector) {
  return driver.evaluate(`(() => {
    const layerKind = (node) => {
      if (node.classList.contains('pending-glow')) return 'glow'
      if (node.classList.contains('pending-halo')) return 'halo'
      return 'ring'
    }
    const effects = [...document.querySelectorAll(${JSON.stringify(effectSelector)})].filter(
      (node) => node.getClientRects().length > 0,
    )
    return effects.flatMap((effect) => {
      return [...effect.querySelectorAll('.pending-glow, .pending-halo, .pending-ring')].map((node) => {
        const style = getComputedStyle(node)
        const rect = node.getBoundingClientRect()
        const tone = node.closest('[data-tone]')
        return {
          layer: layerKind(node),
          tone: tone?.getAttribute('data-tone') ?? null,
          toneIsActive: tone !== null && tone.classList.contains('opacity-100'),
          backgroundImage: style.backgroundImage.slice(0, 90),
          isGradientBackground: style.backgroundImage.includes('gradient('),
          isStaticImage: /^url\\(["']?data:image\\/png;base64,/.test(style.backgroundImage.trim()),
          backgroundSize: style.backgroundSize,
          maskImage: style.maskImage.slice(0, 140),
          webkitMaskImage: style.webkitMaskImage.slice(0, 140),
          filter: style.filter,
          backdropFilter: style.backdropFilter,
          animationName: style.animationName,
          opacity: Number(style.opacity),
          width: rect.width,
          height: rect.height,
        }
      })
    })
  })()`)
}

/**
 * Every pending layer must paint one baked static PNG with no CSS mask or filter.
 */
export function assertStaticPendingLayers(layers, label) {
  if (!Array.isArray(layers) || layers.length === 0) {
    throw new Error(`${label}: no visible pending layers`)
  }

  for (const layer of layers) {
    const where = `${label}: ${String(layer.tone)} ${String(layer.layer)}`

    if (layer.isGradientBackground) {
      throw new Error(`${where} still paints a CSS gradient: ${layer.backgroundImage}`)
    }

    if (!layer.isStaticImage) {
      throw new Error(`${where} has no baked static PNG background: ${layer.backgroundImage}`)
    }

    if (layer.backgroundSize !== '100% 100%') {
      throw new Error(`${where} does not fill with the baked image: ${layer.backgroundSize}`)
    }

    if (layer.maskImage !== 'none') {
      throw new Error(`${where} has mask-image ${layer.maskImage}`)
    }

    if (layer.webkitMaskImage !== 'none') {
      throw new Error(`${where} has -webkit-mask-image ${layer.webkitMaskImage}`)
    }

    if (layer.filter !== 'none') {
      throw new Error(`${where} has filter ${layer.filter}`)
    }

    if (layer.backdropFilter !== 'none') {
      throw new Error(`${where} has backdrop-filter ${layer.backdropFilter}`)
    }

    if (layer.width < 1 || layer.height < 1) {
      throw new Error(`${where} has no size ${String(layer.width)}x${String(layer.height)}`)
    }
  }
}

/**
 * The glow at its largest 1.04 scale must stay inside the clipping effect box.
 */
export async function assertGlowInsideCard(driver, effectSelector, label) {
  const results = await driver.evaluate(`(() => {
    const scale = 1.04
    const effects = [...document.querySelectorAll(${JSON.stringify(effectSelector)})].filter(
      (node) => node.getClientRects().length > 0,
    )
    return effects.map((effect) => {
      const tones = [...effect.querySelectorAll('.pending-tone')]
      const active = tones.find((node) => node.classList.contains('opacity-100')) ?? tones[0]
      const glow = active?.querySelector('.pending-glow')
      const tone = glow?.closest('.pending-tone')
      if (glow === null || glow === undefined || tone === null || tone === undefined) {
        return { hasGlow: false }
      }
      const effectRect = effect.getBoundingClientRect()
      const toneRect = tone.getBoundingClientRect()
      const width = glow.offsetWidth
      const height = glow.offsetHeight
      const centerX = toneRect.left + glow.offsetLeft + width / 2
      const centerY = toneRect.top + glow.offsetTop + height / 2
      return {
        hasGlow: true,
        tone: tone.getAttribute('data-tone'),
        effect: {
          left: effectRect.left,
          top: effectRect.top,
          right: effectRect.right,
          bottom: effectRect.bottom,
        },
        max: {
          left: centerX - (width * scale) / 2,
          top: centerY - (height * scale) / 2,
          right: centerX + (width * scale) / 2,
          bottom: centerY + (height * scale) / 2,
        },
      }
    })
  })()`)

  if (!Array.isArray(results) || results.length === 0) {
    throw new Error(`${label}: no pending effect to measure`)
  }

  for (const result of results) {
    if (!result.hasGlow) {
      throw new Error(`${label}: the active pending tone has no glow layer`)
    }

    const tolerance = 0.5
    const { effect, max } = result

    if (
      max.left < effect.left - tolerance ||
      max.top < effect.top - tolerance ||
      max.right > effect.right + tolerance ||
      max.bottom > effect.bottom + tolerance
    ) {
      throw new Error(`${label}: the glow leaves its card at scale 1.04: ${JSON.stringify(result)}`)
    }
  }
}
