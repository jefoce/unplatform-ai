import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import type { MaskWire } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolRecord, ToolRecordOutput } from '@/core/schemas/tool-record'

import { syncRecordEditSummary } from '../../edits/record-summary'
import { writeFileAtomic } from '../../fs/atomic-file'
import { editRecordDir, editVersionFileName, editVersionRef } from '../../fs/edit-files'
import { isAbortError } from '../../http'
import { readMaskPng } from '../../mask-files'
import { assertMaskSize } from '../../media/mask-wire'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { uploadMaskRefs } from '../../providers/custom/mask-upload'
import { fetchCustomResultBuffer } from '../../providers/custom/result'
import { readEditStackStrict, saveEditStack } from '../../repos/edit-stacks'
import { withLock } from '../../sync/lock'
import { resolveSource, rootVersion } from '../source'

interface AppendMaskRunParams {
  record: ToolRecord
  png: Buffer
  width: number
  height: number
  label: string
  signal?: AbortSignal
}

interface AppendVersionParams {
  recordId: string
  version: EditVersion
  root: EditVersion | null
  signal?: AbortSignal
}

function appendVersion(params: AppendVersionParams): Promise<void> {
  const { recordId, version, root, signal } = params

  return withLock(recordId, async () => {
    signal?.throwIfAborted()

    let base = await readEditStackStrict(recordId)

    if (isNil(base)) {
      if (isNil(root)) {
        throw new Error(`No edit stack for ${recordId}`)
      }

      base = { recordId, coverId: root.id, versions: [root] }
    }

    await saveEditStack({
      recordId,
      coverId: version.id,
      versions: [...base.versions, version],
    })
  })
}

/**
 * Writes one run result and makes it the new cover version.
 */
async function appendMaskRunVersion(params: AppendMaskRunParams): Promise<EditVersion> {
  const { record, png, width, height, label, signal } = params
  const source = await resolveSource(record.source, 'Run with')
  const versionId = randomUUID()
  const name = editVersionFileName({ versionId, ext: 'png' })
  const file = editVersionRef({ recordId: source.recordId, name })

  const version: EditVersion = {
    id: versionId,
    parentId: source.parentVersionId,
    toolId: record.id,
    file,
    width,
    height,
    hasAlpha: false,
    label,
    createdAt: new Date().toISOString(),
    status: 'completed',
  }

  const dir = editRecordDir(source.recordId)
  const filePath = path.join(dir, name)

  signal?.throwIfAborted()

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(filePath, png)

  let root: EditVersion | null = null

  if (isNil(source.parentVersionId)) {
    root = rootVersion(source)
  }

  try {
    await appendVersion({ recordId: source.recordId, version, root, signal })
  } catch (error) {
    if (isAbortError(error)) {
      await fs.rm(filePath, { force: true }).catch(() => {})
    }

    throw error
  }

  await syncRecordEditSummary(source.recordId)

  return version
}

interface MaskWireForParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  signal: AbortSignal
}

export async function maskWireFor(params: MaskWireForParams): Promise<MaskWire[] | undefined> {
  const { record, endpoint, signal } = params

  if (record.role !== 'inpaint' && record.role !== 'clean_up') {
    return undefined
  }

  const source = await resolveSource(record.source, 'Run with')
  const maskIds = record.masks ?? []

  if (isEmpty(maskIds)) {
    throw new Error('No masks are attached to this version')
  }

  const masks = await Promise.all(
    maskIds.map(async (maskId, index) => {
      const bytes = await readMaskPng(maskId)

      if (isNil(bytes)) {
        throw new Error(`The mask ${maskId} is not stored`)
      }

      await assertMaskSize({ mask: bytes, width: source.width, height: source.height })

      return { index: index + 1, bytes, prompt: null, refIndex: null }
    }),
  )

  return uploadMaskRefs({ endpoint, masks, signal })
}

export async function mockMaskRunOutputs(
  record: ToolRecord,
  signal: AbortSignal,
): Promise<ToolRecordOutput[]> {
  const source = await resolveSource(record.source, 'Run with')

  signal.throwIfAborted()

  const png = await sharpQueue.run(async () => {
    return sharp({
      create: { width: source.width, height: source.height, channels: 3, background: '#56c46e' },
    })
      .png()
      .toBuffer()
  })

  const version = await appendMaskRunVersion({
    record,
    png,
    width: source.width,
    height: source.height,
    label: 'Run with',
    signal,
  })

  return [
    {
      index: 0,
      kind: 'image',
      file: path.join(editRecordDir(source.recordId), path.basename(version.file)),
      role: 'primary',
      width: version.width,
      height: version.height,
    },
  ]
}

interface SaveMaskRunResultParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  url: string
  signal: AbortSignal
}

export async function saveMaskRunResult(params: SaveMaskRunResultParams): Promise<void> {
  const { record, endpoint, url, signal } = params
  const png = await fetchCustomResultBuffer({ endpoint, url, kind: 'image', signal })

  const metadata = await sharpQueue.run(() => {
    return sharp(png, SHARP_INPUT_OPTIONS).metadata()
  })

  if (isNil(metadata.width) || isNil(metadata.height)) {
    throw new Error('Tool image has no size')
  }

  await appendMaskRunVersion({
    record,
    png,
    width: metadata.width,
    height: metadata.height,
    label: 'Run with',
    signal,
  })
}
