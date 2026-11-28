import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isNil, isNumber, isPlainObject, isString } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { isRecordSource, type ToolOutput, type ToolRecord } from '@/core/schemas/tool-record'
import { toolLabelForRole } from '@/core/tools/tool-catalog'

import {
  demoFilePath,
  type DemoToolInput,
  type DemoToolSourceRef,
  matchTool,
} from '../demo/fixtures'
import { appendEditVersion } from '../edits/append-version'
import { editRecordDir, editVersionFileName, editVersionRef } from '../edits/edit-files'
import { writeFileAtomic } from '../fs/atomic-file'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { readEditStack } from '../repos/edit-stacks'
import { updateTool } from '../repos/tools'
import { primaryOutput } from '../tools/common'
import { resolveToolSource, rootVersion as imageRootVersion } from '../tools/source'
import { probeVideo } from '../tools/video/frames'
import { rootVersion as videoRootVersion } from '../tools/video/source'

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
export function demoToolOptions(record: DemoToolRecord): Record<string, string | number> {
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

export function demoToolInput(record: DemoToolRecord): DemoToolInput {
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

interface RootParams {
  record: ToolRecord
}

async function rootFor(params: RootParams): Promise<EditVersion> {
  const { record } = params
  const fromVersionId = record.fromVersionId ?? null

  if (!isRecordSource(record.source)) {
    throw new Error('A demo tool version needs a record source')
  }

  if (record.source.recordKind === 'video') {
    const source = await resolveToolSource({ record, fromVersionId, kind: 'video' })

    return videoRootVersion(source)
  }

  const source = await resolveToolSource({
    record,
    fromVersionId,
    kind: 'image',
    action: toolLabelForRole(record.role),
  })

  return imageRootVersion(source)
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

  const recordId = record.source.recordId
  const meta = await fixtureMeta(fixtureFile, fixture.kind)
  const versionId = randomUUID()
  const rawExt = path.extname(fixtureFile).slice(1)
  const hasExt = isNonEmptyString(rawExt)
  const ext = hasExt ? rawExt : fixture.kind
  const name = editVersionFileName({ versionId, ext })
  const dir = editRecordDir(recordId)
  const file = path.join(dir, name)
  const stack = await readEditStack(recordId)
  let root: EditVersion | null = null

  if (isNil(stack)) {
    root = await rootFor({ record })
  }

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(file, await fs.readFile(fixtureFile))

  await appendEditVersion({
    recordId,
    root,
    parentId: record.fromVersionId ?? null,
    version: {
      id: versionId,
      parentId: null,
      toolId: record.id,
      file: editVersionRef({ recordId, name }),
      width: meta.width,
      height: meta.height,
      hasAlpha: meta.hasAlpha,
      durationSec: meta.durationSec,
      label: toolLabelForRole(record.role),
      createdAt: new Date().toISOString(),
      status: 'completed',
    },
  })

  const outputs = [
    primaryOutput({
      file,
      width: meta.width,
      height: meta.height,
      durationSec: meta.durationSec,
    }),
  ]

  await updateTool(record.id, (current) => {
    return { ...current, outputs, progress: 100 }
  })

  return outputs
}
