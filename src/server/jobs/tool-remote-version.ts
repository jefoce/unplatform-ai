import 'server-only'

import { isNil } from 'lodash-es'

import { RECORD_KINDS } from '@/core/feed/grid-item'
import { isOneOf } from '@/core/guards'
import { isRecordSource, type ToolRecord, type ToolRecordOutput } from '@/core/schemas/tool-record'

import { removeTempDir } from '../fs/temp-dir'
import { runTempDirPath } from '../tools/tool-run-outputs'
import { downloadToolOutput } from './tool-output-download'
import { isRemoteToolOutput } from './tool-output-files'
import { writeRunOutputs } from './tool-run-store'
import { existingRunOutput } from './tool-run-version'

interface WriteRemoteRunVersionParams {
  record: ToolRecord
  signal?: AbortSignal
}

/**
 * Saves a remote tool result as a version on its record source.
 */
export async function writeRemoteRunVersion(
  params: WriteRemoteRunVersionParams,
): Promise<ToolRecordOutput[] | null> {
  const { record, signal } = params

  if (record.destination === 'new-item' || !isRecordSource(record.source)) {
    return null
  }

  const existing = await existingRunOutput(record)

  if (!isNil(existing)) {
    return existing
  }

  const primary = record.outputs.find((output) => {
    return output.role === 'primary' && isRemoteToolOutput(output.file)
  })

  if (isNil(primary)) {
    return null
  }

  if (!isOneOf(RECORD_KINDS, primary.kind)) {
    throw new Error('Tool output kind is not supported')
  }

  const downloaded = await downloadToolOutput({ record, output: primary, signal })
  const abortSignal = signal ?? new AbortController().signal

  const written = await writeRunOutputs({
    record,
    outputs: [
      {
        kind: primary.kind,
        file: downloaded.file,
        width: downloaded.width,
        height: downloaded.height,
        hasAlpha: downloaded.hasAlpha,
        durationSec: downloaded.durationSec,
        epUsed: primary.epUsed,
      },
    ],
    signal: abortSignal,
  })

  await removeTempDir(runTempDirPath(record.id))

  return written
}
