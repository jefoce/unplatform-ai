import { z } from 'zod'

import { storedEnum } from '../schemas/stored-enum'
import { TOOL_KINDS } from './tool-kind'

export const TOOL_DESTINATIONS = ['version', 'new-item'] as const

export type ToolDestination = (typeof TOOL_DESTINATIONS)[number]

/**
 * How a tool run reached the panel, kept for the picker trace.
 */
export const ToolOriginSchema = z.object({
  kind: z.literal('tool'),
  tool: storedEnum(TOOL_KINDS),
  options: z.record(z.string(), z.union([z.string(), z.number()])),
})
