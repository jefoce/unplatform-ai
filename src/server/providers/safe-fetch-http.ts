import 'server-only'

import type { IncomingMessage } from 'node:http'
import { request, type RequestOptions } from 'node:https'
import { isIP, type LookupFunction } from 'node:net'
import { Readable } from 'node:stream'

import { isNil } from 'lodash-es'

export interface PinnedAddress {
  address: string
  family: number
}

interface PinnedLookupParams {
  addresses: readonly PinnedAddress[]
}

function createPinnedLookup(params: PinnedLookupParams): LookupFunction {
  const { addresses } = params

  return (...args) => {
    const [hostname, lookupOptions, callback] = args
    const { all: isAll, family } = lookupOptions
    let candidates = [...addresses]
    const hasNoFamily = isNil(family) || family === 0

    if (!hasNoFamily) {
      candidates = addresses.filter((entry) => {
        return entry.family === family
      })
    }

    const first = candidates[0]

    if (isNil(first)) {
      const error = new Error(`No pinned address for ${hostname}`) as NodeJS.ErrnoException

      error.code = 'ENOTFOUND'

      if (isAll === true) {
        callback(error, [])
      } else {
        callback(error, '')
      }

      return
    }

    if (isAll === true) {
      callback(null, candidates)

      return
    }

    callback(null, first.address, first.family)
  }
}

export interface RequestPinnedParams {
  target: URL
  addresses: readonly PinnedAddress[]
  timeoutMs: number
}

export function requestPinned(params: RequestPinnedParams): Promise<Response> {
  const { target, addresses, timeoutMs } = params

  return new Promise((resolve, reject) => {
    const options: RequestOptions = {
      method: 'GET',
      signal: AbortSignal.timeout(timeoutMs),
      lookup: createPinnedLookup({ addresses }),
    }

    if (isIP(target.hostname) === 0) {
      options.servername = target.hostname
    }

    const req = request(target, options, (res) => {
      try {
        resolve(toResponse(res))
      } catch (error) {
        res.destroy()
        reject(error)
      }
    })

    req.on('error', reject)
    req.end()
  })
}

function toResponse(res: IncomingMessage): Response {
  const status = res.statusCode ?? 502
  const headers = new Headers()

  for (const [name, value] of Object.entries(res.headers)) {
    if (isNil(value)) {
      continue
    }

    if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(name, item)
      }

      continue
    }

    headers.set(name, value)
  }

  const statusText = res.statusMessage ?? ''

  if (status === 204 || status === 205 || status === 304) {
    res.resume()

    return new Response(null, { status, statusText, headers })
  }

  const body = Readable.toWeb(res) as unknown as BodyInit

  return new Response(body, { status, statusText, headers })
}
