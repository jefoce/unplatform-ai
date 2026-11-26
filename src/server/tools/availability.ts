import 'server-only'

import { isNil } from 'lodash-es'

import { toolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'

import { HttpError } from '../errors'
import { readEditStack } from '../repos/edit-stacks'

interface AssertToolAvailableParams {
  kind: ToolKind
  recordId: string
  versionId: string | null
  isVideo: boolean
}

/**
 * Rejects a tool run the selected version forbids.
 * Records without a stack yet allow every tool.
 */
export async function assertToolAvailable(params: AssertToolAvailableParams): Promise<void> {
  const { kind, recordId, versionId, isVideo } = params
  const stack = await readEditStack(recordId)

  if (isNil(stack)) {
    return
  }

  const entry = toolAvailability({ stack, versionId, isVideo })[kind]

  if (entry.enabled) {
    return
  }

  throw new HttpError(409, entry.reason ?? 'This tool is not available')
}
