'use strict'

/**
 * Sends the calls of the Connect buttons to a local stand-in.
 * Preloaded with `--require` after the outbound guard, so any other address stays blocked.
 */

const HOSTS = new Set(['openrouter.ai', 'api.cloudflare.com'])
const origin = process.env.E2E_CONNECT_SITES
const guardedFetch = globalThis.fetch

if (origin !== undefined) {
  globalThis.fetch = function connectFetch(input, init) {
    const url = typeof input === 'string' && URL.canParse(input) ? new URL(input) : null

    if (url === null || !HOSTS.has(url.hostname)) {
      return guardedFetch.call(this, input, init)
    }

    return guardedFetch.call(this, `${origin}/${url.hostname}${url.pathname}${url.search}`, init)
  }
}
