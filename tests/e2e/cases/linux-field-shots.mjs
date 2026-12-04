import { gotoTab, openApp } from '../lib/dom.mjs'
import { auditField } from '../lib/field-audit.mjs'
import { paintedLuminanceExpression } from '../lib/luminance.mjs'
import { readIsLinux } from '../lib/glass-platform.mjs'
import { withLinuxPlatform } from '../lib/linux-agent.mjs'

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

async function imageFieldCase(context) {
  const { driver, width } = context

  await withLinuxPlatform(context, async () => {
    await openApp(context)

    assert(await readIsLinux(driver), 'the Linux user agent did not set the Linux platform')

    // Fails on the worst green pixel. The button overhang stays excluded.
    await auditField({ driver, tab: 'Image', width, shotName: 'linux-field-image' })
  })
}

async function audioChipCase(context) {
  const { driver, width } = context

  await withLinuxPlatform(context, async () => {
    await openApp(context)
    await gotoTab(driver, 'Video')
    await driver.waitFor(`window.__e2e.exists('[data-prompt-card]')`, 30_000, 'the prompt card')

    const card = await driver.evaluate(paintedLuminanceExpression('[data-prompt-card]'))
    const audio = await driver.evaluate(
      paintedLuminanceExpression('[data-prompt-card] [data-prompt-chip="audio"]'),
    )

    if (card === null || audio === null) {
      throw new Error('a prompt card chip is missing')
    }

    if (audio < card + 3) {
      throw new Error(`audio chip ${String(audio)} is under ${String(card + 3)} over its card`)
    }

    console.log(
      `# screenshot ${await driver.captureScreenshot(`linux-audio-chip-card-${String(width)}`)}`,
    )
  })
}

export const widths = [1440, 2560]

export const globs = [
  'src/app/globals.css',
  'src/features/generator/prompt/**',
  'src/features/image-generator/**',
]

export const linuxFieldShotCases = [
  {
    name: 'linux/image-field',
    run: imageFieldCase,
  },
  {
    name: 'linux/audio-chip-card',
    run: audioChipCase,
  },
]
