import { z } from 'zod'

import { TOOL_KINDS, type ToolKind } from '@/core/tools/tool-kind'
import { TOOL_ENGINES } from '@/core/tools/tool-types'
import { readLocal, writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

const ToolEngineMapSchema = z.partialRecord(z.enum(TOOL_KINDS), z.enum(TOOL_ENGINES))

export type ToolEngineMap = z.infer<typeof ToolEngineMapSchema>

type ToolEngine = (typeof TOOL_ENGINES)[number]

interface RememberToolEngineParams {
  map: ToolEngineMap
  tool: ToolKind
  engine: ToolEngine
}

/**
 * Adds one tool engine to the remembered map.
 */
export function withToolEngine(params: RememberToolEngineParams): ToolEngineMap {
  const { map, tool, engine } = params

  return { ...map, [tool]: engine }
}

export function readToolEngines(): ToolEngineMap {
  return readLocal(STORAGE_KEYS.toolEngines, ToolEngineMapSchema).value ?? {}
}

/**
 * Remembers the engine a tool last ran with. The tool itself is not stored.
 */
export function rememberToolEngine(tool: ToolKind, engine: ToolEngine): void {
  writeLocal(STORAGE_KEYS.toolEngines, withToolEngine({ map: readToolEngines(), tool, engine }))
}
