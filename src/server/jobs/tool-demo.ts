import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil, isNumber, isPlainObject, isString } from 'lodash-es'

import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'
import type { ToolOutput } from '@/core/tools/tool-output'

import {
  demoFilePath,
  type DemoToolInput,
  type DemoToolSourceRef,
  matchTool,
} from '../demo/fixtures'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { probeVideo } from '../tools/video/frames'
import { copyRunTempFile } from './tool-run-outputs'

type DemoToolRecord = Pick<
  ToolRecord,
  'role' | 'source' | 'inputs' | 'toolOptions' | 'fromVersionId'
>

interface FixtureMeta {
  width: number
  height: number
  hasAlpha: boolean
  durationSec?: number
}

function sourceOf(record: DemoToolRecord): DemoToolSourceRef {
  if (isRecordSource(record.source)) {
    return {
      recordId: record.source.recordId,
      versionId: record.fromVersionId ?? record.source.outputId,
    }
  }

  return { uploadId: record.source.uploadId }
}

/**
 * Flattens the tool inputs and options into the scalar bag a fixture matches.
 * Arrays and booleans are left out of a fixture match.
 */
function demoToolOptions(record: DemoToolRecord): Record<string, string | number> {
  const options: Record<string, string | number> = {}
  const sources = [record.inputs, record.toolOptions ?? {}]

  for (const source of sources) {
    if (!isPlainObject(source)) {
      continue
    }

    for (const [key, value] of Object.entries(source)) {
      if (isString(value)) {
        options[key] = value
        continue
      }

      if (isNumber(value) && Number.isFinite(value)) {
        options[key] = value
      }
    }
  }

  return options
}

function demoToolInput(record: DemoToolRecord): DemoToolInput {
  return { tool: record.role, source: sourceOf(record), options: demoToolOptions(record) }
}

async function fixtureMeta(file: string, kind: 'image' | 'video'): Promise<FixtureMeta> {
  if (kind === 'video') {
    const info = await probeVideo(file)

    return {
      width: info.width,
      height: info.height,
      hasAlpha: info.hasAlpha,
      durationSec: info.durationSec,
    }
  }

  const metadata = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS).metadata()
  })

  return {
    width: metadata.width ?? 1,
    height: metadata.height ?? 1,
    hasAlpha: metadata.hasAlpha ?? false,
  }
}

export interface RunDemoToolParams {
  record: ToolRecord
  signal: AbortSignal
}

/**
 * Runs a matched tool fixture as its own version.
 * Null means the mock engine produces the output instead.
 */
export async function runDemoTool(params: RunDemoToolParams): Promise<ToolOutput[] | null> {
  const { record, signal } = params
  const fixture = matchTool(demoToolInput(record))

  if (isNil(fixture) || !isRecordSource(record.source)) {
    return null
  }

  const fixtureFile = demoFilePath(fixture.output)

  if (isNil(fixtureFile)) {
    return null
  }

  if (fixture.runningMs > 0) {
    await delay(fixture.runningMs, undefined, { signal })
  }

  signal.throwIfAborted()

  const meta = await fixtureMeta(fixtureFile, fixture.kind)
  const file = await copyRunTempFile({ recordId: record.id, source: fixtureFile })

  return [
    {
      file,
      kind: fixture.kind,
      width: meta.width,
      height: meta.height,
      hasAlpha: meta.hasAlpha,
      durationSec: meta.durationSec,
      label: toolLabelForRole(record.role),
    },
  ]
}
