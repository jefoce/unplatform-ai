'use strict'

/**
 * Sends requests for the model sites to the local stand-in of an MLX case.
 * Preloaded with `--require` after the outbound guard, so any other address stays blocked.
 */

const os = process.getBuiltinModule('node:os')

const SITE_HOSTS = new Set(['huggingface.co', 'civitai.com', 'github.com'])

/** macOS 14, which the engine does not support. */
const OLD_DARWIN = '23.0.0'

const origin = process.env.E2E_MLX_SITES
const guardedFetch = globalThis.fetch

if (origin !== undefined) {
  globalThis.fetch = function siteFetch(input, init) {
    const url = typeof input === 'string' && URL.canParse(input) ? new URL(input) : null

    if (url === null || url.protocol !== 'https:' || !SITE_HOSTS.has(url.hostname)) {
      return guardedFetch.call(this, input, init)
    }

    return guardedFetch.call(this, `${origin}/${url.hostname}${url.pathname}${url.search}`, init)
  }
}

if (process.env.E2E_MLX_OLD_MACOS === '1') {
  os.release = () => {
    return OLD_DARWIN
  }
}
