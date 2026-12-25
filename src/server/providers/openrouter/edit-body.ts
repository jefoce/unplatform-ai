import 'server-only'

import { isNil } from 'lodash-es'

import type { VideoEdit } from '@/core/presets/video/edit'
import type { GenerationInput } from '@/core/schemas/generation-record'

interface EditOptions {
  task?: 'edit'
  duration?: number
  resolution?: string
  seed?: number
}

/**
 * Options one model accepts in an edit. A field a model does not take is left out,
 * because providers answer it with an error instead of ignoring it.
 */
export function editOptions(input: GenerationInput, edit: VideoEdit): EditOptions {
  const options: EditOptions = {}

  if (edit.task === 'edit') {
    options.task = 'edit'
  }

  if (edit.sendsDuration) {
    options.duration = input.duration
  }

  if (edit.hasResolution) {
    options.resolution = input.resolution
  }

  if (edit.hasSeed && !isNil(input.seed)) {
    options.seed = input.seed
  }

  return options
}

/**
 * The clip first, then the reference images.
 */
export function editMediaIds(input: GenerationInput): string[] {
  if (isNil(input.editSource)) {
    throw new Error('An edit needs a clip')
  }

  return [input.editSource, ...input.references]
}
