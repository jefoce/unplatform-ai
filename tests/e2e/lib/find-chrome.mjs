/**
 * Standard Chrome and Chromium binary paths per platform.
 * `resolveChrome` checks them in order after `CHROME_PATH`.
 */
const PLATFORM_PATHS = {
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary',
  ],
  linux: [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/opt/google/chrome/chrome',
  ],
  win32: [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Chromium\\Application\\chrome.exe',
  ],
}

/**
 * Candidate binary paths for a platform, empty when the platform is unknown.
 */
export function chromePaths(platform = process.platform) {
  return PLATFORM_PATHS[platform] ?? []
}

/**
 * Resolves the browser binary. `CHROME_PATH` is the override and fails loudly,
 * otherwise the first standard path that exists wins.
 */
export async function resolveChrome(params) {
  const { explicit, platform = process.platform, isFile } = params
  const override = explicit?.trim()

  if (override !== undefined && override !== '') {
    if (await isFile(override)) {
      return override
    }

    throw new Error(
      `No Chrome binary at ${override}. Set CHROME_PATH to a Chrome or Chromium binary.`,
    )
  }

  for (const candidate of chromePaths(platform)) {
    if (await isFile(candidate)) {
      return candidate
    }
  }

  throw new Error(
    'No Chrome or Chromium binary found in the standard paths. Set CHROME_PATH to one.',
  )
}
