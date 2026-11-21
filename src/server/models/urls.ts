import 'server-only'

import { MODEL_DOWNLOAD_HOSTS } from '@/core/models/model-schema'

import { ModelError } from './errors'

const MODEL_HOST_SET = new Set<string>(MODEL_DOWNLOAD_HOSTS)

/**
 * Manifest and release URLs stay on an allowed download host.
 * Redirects may land on the same hosts.
 */
export function assertModelUrl(value: string): void {
  const url = parseUrl(value)

  if (url.protocol !== 'https:' || !MODEL_HOST_SET.has(url.hostname)) {
    throw new ModelError('host', 'Model URL must use HTTPS on an allowed download host')
  }
}

export function assertModelRedirectUrl(value: string): void {
  const url = parseUrl(value)

  if (url.protocol !== 'https:' || !MODEL_HOST_SET.has(url.hostname)) {
    throw new ModelError('host', 'Model redirect left an allowed download host')
  }
}

function parseUrl(value: string): URL {
  try {
    return new URL(value)
  } catch {
    throw new ModelError('host', 'Model URL is invalid')
  }
}
