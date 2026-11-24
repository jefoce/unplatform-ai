import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolOutput, ToolRecord } from '@/core/schemas/tool-record'

import { editRecordDir, editVersionFileName, editVersionRef } from '../../edits/edit-files'
import { syncRecordEditSummary } from '../../edits/record-summary'
import { writeFileAtomic } from '../../fs/atomic-file'
import { resolveMediaRef } from '../../fs/media-ref'
import sharp, { sharpQueue } from '../../media/sharp'
import { customRequest, requestHeaders } from '../../providers/custom/http'
import { readEditStack, saveEditStack } from '../../repos/edit-stacks'
import { withLock } from '../../sync/lock'
import { resolveSource, rootVersion } from '../source'
import { assertMaskSize, type MaskWire, uploadMaskRefs } from './upload'

interface AppendMaskRunParams {
  record: ToolRecord
  png: Buffer
  width: number
  height: number
  label: string
}

interface AppendVersionParams {
  recordId: string
  version: EditVersion
  root: EditVersion | null
}

function appendVersion(params: AppendVersionParams): Promise<void> {
  const { recordId, version, root } = params

  return withLock(recordId, async () => {
    let base = await readEditStack(recordId)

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

interface DownloadPngParams {
  endpoint: CustomEndpoint
  url: string
  signal: AbortSignal
}

/**
 * Reads a job result from the endpoint origin. Any other host is rejected.
 */
async function downloadMaskRunPng(params: DownloadPngParams): Promise<Buffer> {
  const { endpoint, url, signal } = params
  const target = new URL(url)
  const base = new URL(endpoint.baseUrl)

  if (target.origin !== base.origin) {
    throw new Error('Tool result host is not allowed')
  }

  const prefix = `${base.pathname.replace(/\/$/, '')}/upai`

  let pathname = target.pathname

  if (pathname.startsWith(`${prefix}/`)) {
    pathname = pathname.slice(prefix.length)
  }

  const res = await customRequest({
    endpoint,
    path: `${pathname}${target.search}`,
    init: { headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.content,
  })

  if (!res.ok) {
    throw new Error(`Tool result download failed (${res.status})`)
  }

  return Buffer.from(await res.arrayBuffer())
}

/**
 * Writes one run result and makes it the new cover version.
 */
async function appendMaskRunVersion(params: AppendMaskRunParams): Promise<EditVersion> {
  const { record, png, width, height, label } = params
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

  await fs.mkdir(dir, { recursive: true })
  await writeFileAtomic(path.join(dir, name), png)

  let root: EditVersion | null = null

  if (isNil(source.parentVersionId)) {
    root = rootVersion(source)
  }

  await appendVersion({ recordId: source.recordId, version, root })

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

  if (record.role !== 'inpaint') {
    return undefined
  }

  const source = await resolveSource(record.source, 'Run with')
  const refs = record.masks ?? []

  if (refs.length === 0) {
    throw new Error('No masks are attached to this version')
  }

  const masks = await Promise.all(
    refs.map(async (ref, index) => {
      const resolved = await resolveMediaRef(ref.split('/'))
      const bytes = await fs.readFile(resolved.absolutePath)

      await assertMaskSize({ mask: bytes, width: source.width, height: source.height })

      return { index: index + 1, bytes, prompt: null, refIndex: null }
    }),
  )

  return uploadMaskRefs({ endpoint, masks, signal })
}

export async function mockMaskRunOutputs(record: ToolRecord): Promise<ToolOutput[]> {
  const source = await resolveSource(record.source, 'Run with')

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
  const png = await downloadMaskRunPng({ endpoint, url, signal })

  const metadata = await sharpQueue.run(() => {
    return sharp(png).metadata()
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
  })
}
