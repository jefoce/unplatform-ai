import 'server-only'

import type { ModelErrorKind } from '@/core/models/model-types'

import { HttpError } from '../errors'

const STATUS_BY_KIND: Record<ModelErrorKind, number> = {
  'no-space': 507,
  network: 502,
  checksum: 502,
  host: 502,
  file: 500,
}

/**
 * Typed failure the engine pack routes turn into a plain message.
 */
export class EnginePackError extends HttpError {
  readonly kind: ModelErrorKind

  constructor(kind: ModelErrorKind, message: string) {
    super(STATUS_BY_KIND[kind], message)
    this.name = 'EnginePackError'
    this.kind = kind
  }
}
