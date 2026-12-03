import { openApp } from '../lib/dom.mjs'
import { auditField } from '../lib/field-audit.mjs'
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
]
