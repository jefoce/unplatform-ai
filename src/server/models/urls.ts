import 'server-only'

import { ModelError } from './errors'

const MODEL_HOST = 'huggingface.co'
const HUGGING_FACE_SUFFIXES = ['.huggingface.co', '.hf.co'] as const

/**
 * Manifest URLs stay on the Hub.
 * Redirects may land on an LFS or Xet host.
 */
export function assertModelUrl(value: string): void {
  const url = parseUrl(value)

  if (url.protocol !== 'https:' || url.hostname !== MODEL_HOST) {
    throw new ModelError('host', `Model URL must use HTTPS on ${MODEL_HOST}`)
  }
}

export function assertModelRedirectUrl(value: string): void {
  const url = parseUrl(value)

  const isHubHost =
    url.hostname === MODEL_HOST ||
    HUGGING_FACE_SUFFIXES.some((suffix) => {
      return url.hostname.endsWith(suffix)
    })

  if (url.protocol !== 'https:' || !isHubHost) {
    throw new ModelError('host', 'Model redirect left Hugging Face')
  }
}

function parseUrl(value: string): URL {
  try {
    return new URL(value)
  } catch {
    throw new ModelError('host', 'Model URL is invalid')
  }
}
