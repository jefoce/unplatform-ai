import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import type { BytesToolOutput, ToolOutput as RunOutput } from '@/core/tools/tool-output'

import { editMaskFileName, editVersionRef } from '../edits/edit-files'
import { writeFileAtomic } from '../fs/atomic-file'
import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'

/**
 * A run output carried in memory instead of a temp file.
 */
export function isBytesOutput(output: RunOutput): output is BytesToolOutput {
  return 'data' in output
}

/**
 * Rejects encoded bytes sharp cannot read as an image.
 */
export async function assertImageBytes(output: BytesToolOutput): Promise<void> {
  if (output.kind !== 'image') {
    return
  }

  // Header-only metadata on the bounded queue, never a decode of the pixels.
  const meta = await sharpQueue.run(() => {
    return sharp(Buffer.from(output.data), SHARP_INPUT_OPTIONS).metadata()
  })

  if (isNil(meta.format) || isNil(meta.width) || isNil(meta.height)) {
    throw new Error('The tool produced an unreadable image')
  }
}

export interface WriteMaskBytesParams {
  recordId: string
  versionId: string
  dir: string
  mask: Uint8Array | undefined
}

/**
 * Writes a mask buffer beside its version, once, through commitFile.
 */
export async function writeMaskBytes(params: WriteMaskBytesParams): Promise<string[] | undefined> {
  const { recordId, versionId, dir, mask } = params

  if (isNil(mask)) {
    return undefined
  }

  const name = editMaskFileName({ versionId, index: 0, ext: 'png' })

  await writeFileAtomic(path.join(dir, name), Buffer.from(mask))

  return [editVersionRef({ recordId, name })]
}
