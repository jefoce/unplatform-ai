import type { z } from 'zod'

import type { LowMemoryBodySchema } from './tool-types'

interface LowMemoryParams {
  requiredMb: number
  availableMb: number
  totalMb: number
}

/**
 * Error raised when the machine lacks the memory a tool needs.
 */
export class LowMemoryError extends Error {
  readonly code = 'low_memory'
  readonly requiredMb: number
  readonly availableMb: number
  readonly totalMb: number
  readonly body: z.infer<typeof LowMemoryBodySchema>

  constructor(params: LowMemoryParams) {
    const { requiredMb, availableMb, totalMb } = params

    super(
      `Not enough memory: ${String(requiredMb)} MB needed, ${String(availableMb)} MB available.`,
    )

    this.name = 'LowMemoryError'
    this.requiredMb = requiredMb
    this.availableMb = availableMb
    this.totalMb = totalMb
    this.body = { code: this.code, requiredMb, availableMb, totalMb }
  }
}
