import { openApp } from '../lib/dom.mjs'

const WAIT_MS = 30_000
const BOOT_PATHS = [
  '/api/models',
  '/api/settings/secrets',
  '/api/credits',
  '/api/tools/available',
  '/api/system/capabilities',
]

/**
 * Counts each boot URL once after an uncached reload.
 * A duplicate means a consumer mounted, or revalidated, past the shared SWR dedupe window.
 */
function bootFetchCounts(entries, paths = BOOT_PATHS) {
  const counts = new Map(
    paths.map((path) => {
      return [path, 0]
    }),
  )

  for (const entry of entries) {
    const current = counts.get(entry)

    if (current !== undefined) {
      counts.set(entry, current + 1)
    }
  }

  return counts
}

export function duplicateBootFetches(entries, paths = BOOT_PATHS) {
  const counts = new Map()

  for (const entry of entries) {
    for (const path of paths) {
      // Exact path, so subpaths and query variants are separate URLs.
      if (entry !== path) {
        continue
      }

      counts.set(path, (counts.get(path) ?? 0) + 1)
    }
  }

  return [...counts.entries()]
    .filter(([, count]) => {
      return count > 1
    })
    .map(([path, count]) => {
      return `${path} x${String(count)}`
    })
}

async function collectResourcePaths(driver) {
  return driver.evaluate(`performance
    .getEntriesByType('resource')
    .map((entry) => {
      const url = new URL(entry.name)
      return url.pathname + url.search
    })
    .filter((path) => path.startsWith('/api/'))`)
}

async function bootFetchCase(context) {
  const { driver } = context

  await openApp(context)
  await driver.evaluate('performance.clearResourceTimings()')
  await driver.reload()
  await driver.waitForIdle()

  await driver.waitFor(
    `performance.getEntriesByType('resource').some((entry) => entry.name.includes('/api/credits'))`,
    WAIT_MS,
    'the boot requests',
  )

  const entries = await collectResourcePaths(driver)
  const counts = [...bootFetchCounts(entries)].map(([path, count]) => {
    return `${path} x${String(count)}`
  })

  console.log(`# boot fetches: ${counts.join(', ')}`)

  const duplicates = duplicateBootFetches(entries)

  if (duplicates.length > 0) {
    throw new Error(`Duplicate boot fetches: ${duplicates.join(', ')}`)
  }
}

export const widths = [1440]

export const globs = ['src/lib/api/**', 'src/features/studio/**']

export const bootFetchCases = [
  {
    name: 'boot/fetch-once',
    run: bootFetchCase,
    needsSeed: false,
  },
]
