import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import type { ImageOutput, ImageOutputMediaType, ImageRecord } from '@/core/schemas/image-record'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../media/sharp'
import { IMAGES_DIR } from '../paths'
import { seedForImage } from './image-calls'
import { savingTextOf } from './image-interrupt'

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const

type ImageExtension = (typeof IMAGE_EXTENSIONS)[number]

const MEDIA_TYPE_BY_EXTENSION: Record<ImageExtension, ImageOutputMediaType> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

interface RecoverOutputParams {
  record: ImageRecord
  output: ImageOutput
}

/** A pending output whose file survived the crash becomes saved with its planned id. */
async function recoverOutput(params: RecoverOutputParams): Promise<ImageOutput> {
  const { record, output } = params

  for (const extension of IMAGE_EXTENSIONS) {
    const name = `${record.id}-${output.index}${extension}`
    const file = path.join(IMAGES_DIR, name)

    const stats = await fs.stat(file).catch(() => {
      return null
    })

    if (stats?.isFile() !== true) {
      continue
    }

    const meta = await sharpQueue
      .run(() => {
        return sharp(file, SHARP_INPUT_OPTIONS).metadata()
      })
      .catch(() => {
        return null
      })

    if (isNil(meta?.width) || isNil(meta.height)) {
      continue
    }

    return {
      id: output.id,
      index: output.index,
      status: 'saved',
      file: name,
      mediaType: MEDIA_TYPE_BY_EXTENSION[extension],
      width: meta.width,
      height: meta.height,
      bytes: stats.size,
      favorite: false,
      seed: seedForImage(record.seedUsed, output.index),
    }
  }

  return { id: output.id, index: output.index, status: 'failed', error: savingTextOf(record) }
}

/** Outputs of a save that did not finish, with every picture that made it to disk. */
export async function recoverSaving(record: ImageRecord): Promise<ImageOutput[]> {
  const outputs: ImageOutput[] = []

  for (const output of record.outputs) {
    if (output.status !== 'pending') {
      outputs.push(output)
      continue
    }

    outputs.push(await recoverOutput({ record, output }))
  }

  return outputs
}
