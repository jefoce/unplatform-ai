import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import type { ToolRecord } from '@/core/schemas/tool-record'

import { IMAGES_DIR, VIDEOS_DIR } from '../paths'
import { readEditStack } from '../repos/edit-stacks'
import { getGeneration } from '../repos/generations'
import { getImage } from '../repos/images'
import type { NewItem } from './tool-item-build'
import { toolOutputRef } from './tool-output-files'

/**
 * Detects a destination record and stack already written by this tool run.
 */
export async function existingNewItem(record: ToolRecord): Promise<NewItem | null> {
  const stack = await readEditStack(record.id)

  const version = stack?.versions.find((entry) => {
    return entry.toolId === record.id
  })

  if (isNil(version)) {
    return null
  }

  const image = await getImage(record.id)

  if (!isNil(image)) {
    const saved = image.outputs.find((output) => {
      return output.status === 'saved'
    })

    if (isNil(saved)) {
      return null
    }

    return {
      recordId: record.id,
      output: {
        index: 0,
        kind: 'image',
        file: toolOutputRef(path.join(IMAGES_DIR, saved.file)),
        role: 'primary',
        width: saved.width,
        height: saved.height,
      },
    }
  }

  const generation = await getGeneration(record.id)

  if (!isNil(generation) && !isNil(generation.output)) {
    return {
      recordId: record.id,
      output: {
        index: 0,
        kind: 'video',
        file: toolOutputRef(path.join(VIDEOS_DIR, generation.output.video)),
        role: 'primary',
        width: generation.output.width,
        height: generation.output.height,
        durationSec: generation.output.durationSec,
      },
    }
  }

  return null
}
