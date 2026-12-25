'use strict'

/**
 * Sends the calls of the Connect buttons, and files for R2, to a local stand-in.
 * Preloaded with `--require` after the outbound guard, so any other address stays blocked.
 */

const http = process.getBuiltinModule('node:http')
const https = process.getBuiltinModule('node:https')

const R2_HOST = /\.r2\.cloudflarestorage\.com$/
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

  const guardedRequest = https.request

  // The S3 client does not use fetch.
  https.request = function connectRequest(options, ...rest) {
    const host = String(options?.hostname ?? options?.host ?? '')

    if (!R2_HOST.test(host)) {
      return guardedRequest.call(this, options, ...rest)
    }

    const { hostname, port } = new URL(origin)
    const local = {
      ...options,
      protocol: 'http:',
      host: hostname,
      hostname,
      port,
      agent: undefined,
    }

    return http.request({ ...local, path: `/${host}${options.path}` }, ...rest)
  }
}
