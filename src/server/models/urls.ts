import 'server-only'

import { ModelError } from './errors'

const MODEL_HOSTS = ['huggingface.co', 'github.com', 'objects.githubusercontent.com'] as const
const MODEL_HOST_SET = new Set<string>(MODEL_HOSTS)
const HUGGING_FACE_SUFFIXES = ['.huggingface.co', '.hf.co'] as const

/**
 * Manifest and release URLs stay on an allowed download host.
 * Redirects may land on an LFS, Xet or GitHub release host.
 */
export function assertModelUrl(value: string): void {
  const url = parseUrl(value)

  if (url.protocol !== 'https:' || !MODEL_HOST_SET.has(url.hostname)) {
    throw new ModelError('host', 'Model URL must use HTTPS on an allowed download host')
  }
}

export function assertModelRedirectUrl(value: string): void {
  const url = parseUrl(value)

  const isAllowedHost =
    MODEL_HOST_SET.has(url.hostname) ||
    HUGGING_FACE_SUFFIXES.some((suffix) => {
      return url.hostname.endsWith(suffix)
    })

  if (url.protocol !== 'https:' || !isAllowedHost) {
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
