import { isNil } from 'lodash-es'

import type { PixelSize } from '../../media/geometry'
import type { ResolvedTransport } from '../../transport'
import type { VideoPreset } from './types'

/**
 * `omit` is for a model that only edits and does not list the task, because the
 * provider rejects a task its catalog does not name.
 */
type VideoEditTask = 'edit' | 'omit'

interface VideoEditClip {
  minSec: number
  maxSec: number
  maxBytes: number
  minSidePx: number
}

/**
 * Clip format a model insists on. The app converts a clip that does not have it.
 */
export interface VideoEditFormat {
  fps: number

  /**
   * True when only this rate works. Otherwise it is the highest one.
   */
  isExactFps: boolean

  /**
   * The only sizes the model takes, or null when any size up to the limit works.
   */
  sizes: readonly PixelSize[] | null

  /**
   * Longest and shortest side, for models without fixed sizes.
   */
  maxSize: PixelSize | null
}

/**
 * How a model edits one uploaded clip. Every block names its source next to it.
 */
export interface VideoEdit {
  task: VideoEditTask

  /**
   * True once a real run showed the request, the price and the result are right.
   * An unchecked model stays off the Edit list.
   */
  isChecked: boolean
  clip: VideoEditClip
  format: VideoEditFormat | null

  /**
   * Largest clip the model takes inside the request, or null when it needs a link.
   */
  inlineMaxBytes: number | null

  /**
   * Image references the model takes next to the clip.
   */
  images: number

  /**
   * The user picks an output size. Otherwise the result follows the clip.
   */
  hasResolution: boolean
  hasSeed: boolean

  /**
   * The provider wants the clip length as whole seconds.
   */
  sendsDuration: boolean

  /**
   * Clip seconds bill on top of the output seconds.
   */
  billsInput: boolean

  /**
   * Each side bills as whole seconds, rounded up.
   */
  billsWholeSeconds: boolean
}

export interface VideoEditSupport {
  canEdit: boolean
  reason: string | null
}

/**
 * Reason a model that needs a link gives while cloud storage is off.
 */
export const EDIT_NEEDS_REMOTE = 'Needs cloud storage (R2)'

/**
 * How the clip travels: a link when cloud storage is on, inside the request when the
 * model takes that, else a link the user has to set storage up for.
 */
export function editClipTransport(edit: VideoEdit, isRemoteConfigured: boolean): ResolvedTransport {
  if (!isRemoteConfigured && !isNil(edit.inlineMaxBytes)) {
    return 'base64'
  }

  return 'url'
}

/**
 * Reason for a model nobody ran for real yet.
 */
export const EDIT_UNCHECKED = 'Editing with this model is not checked yet'

/**
 * Tasks the live catalog names for one model. Null means it names none, and the provider then
 * rejects a request that does. Only a model that sends no task works in that case.
 */
interface LiveModelTasks {
  tasks: readonly string[] | null
}

/**
 * Whether one preset can edit a clip right now.
 * The preset opens the door and the live catalog can only close it. Without a catalog the
 * preset decides.
 */
export function videoEditSupport(
  preset: VideoPreset,
  live: LiveModelTasks | null,
): VideoEditSupport {
  if (isNil(preset.edit)) {
    return { canEdit: false, reason: `${preset.title} cannot edit videos` }
  }

  if (isNil(live)) {
    return { canEdit: true, reason: null }
  }

  const { tasks } = live
  const isListed = tasks?.includes('edit') === true
  const isUnlistedOnPurpose = isNil(tasks) && preset.edit.task === 'omit'

  if (!isListed && !isUnlistedOnPurpose) {
    return { canEdit: false, reason: 'Editing is not available right now' }
  }

  return { canEdit: true, reason: null }
}
