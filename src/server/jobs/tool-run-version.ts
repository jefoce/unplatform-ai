import 'server-only'

import { isNil } from 'lodash-es'

import type { MediaKind } from '@/core/media/media-types'
import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'
import { isVideoToolRole } from '@/core/tools/tool-types'

import { readEditStackStrict } from '../repos/edit-stacks'

function fallbackOutputKind(record: ToolRecord): MediaKind {
  if (isVideoToolRole(record.role)) {
    return 'video'
  }

  return 'image'
}

/**
 * Returns the output already appended for this run, matched by tool id.
 * A resumed run reuses it instead of appending a duplicate version.
 * Throws when the versions cannot be read, since the output may be among them.
 */
export async function existingRunOutput(record: ToolRecord): Promise<ToolRecordOutput[] | null> {
  if (!isRecordSource(record.source)) {
    return null
  }

  const stack = await readEditStackStrict(record.source.recordId)

  const version = stack?.versions.find((entry) => {
    return entry.toolId === record.id
  })

  if (isNil(version)) {
    return null
  }

  const primary = record.outputs.find((output) => {
    return output.role === 'primary'
  })

  const kind = primary?.kind ?? fallbackOutputKind(record)

  return [
    {
      index: 0,
      kind,
      file: version.file,
      role: 'primary',
      width: version.width,
      height: version.height,
      durationSec: version.durationSec,
      epUsed: version.epUsed,
    },
  ]
}
