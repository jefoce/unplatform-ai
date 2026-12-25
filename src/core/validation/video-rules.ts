import { isNil } from 'lodash-es'

import { type UploadsById } from '../api/uploads'
import { LOW_RES_MIN_PX, MAX_ACTIVE_JOBS, MAX_INLINE_MEDIA_MB } from '../constants'
import { isNonEmptyString } from '../guards'
import { aspectAllowed } from '../media/output-size'
import { primaryBinding } from '../presets/common/bindings'
import type { VideoPreset } from '../presets/video/types'
import type { GenerationInput } from '../schemas/generation-record'
import type { UploadItem } from '../schemas/upload-item'
import { resolveTransport } from '../transport'
import type {
  RuleResult,
  ValidateFramesParams,
  ValidateWithContextParams,
  ValidationContext,
  ValidationIssue,
} from './common'
import { checkReferenceLimits } from './media'
import { missingFrameText } from './references'

const byteLimit = MAX_INLINE_MEDIA_MB * 1024 * 1024

interface CheckUploadParams {
  id: string | null
  role: string
  uploads: UploadsById
  errors: string[]
}

interface CheckFrameKindParams {
  role: string
  upload: UploadItem | null
  errors: string[]
}

interface PromptErrorParams {
  input: GenerationInput
  preset: VideoPreset
  hasStartFrame: boolean
}

const promptTextErrors = (params: PromptErrorParams): string[] => {
  const { input, preset, hasStartFrame } = params
  const prompt = input.prompt.trim()
  const errors: string[] = []

  if (prompt.length > preset.promptMaxChars) {
    errors.push(`Prompt is too long (max ${preset.promptMaxChars} characters)`)
  }

  if (prompt === '' && !(preset.promptOptional && hasStartFrame)) {
    errors.push('Prompt is required')
  }

  return errors
}

const aspectErrors = (params: PromptErrorParams): string[] => {
  const { input, preset, hasStartFrame } = params
  const aspect = input.aspectRatio

  if (aspect === 'auto') {
    const hasAutoFrame = input.tab === 'frames' && hasStartFrame && preset.autoAspectWithFrames

    if (hasAutoFrame) {
      return []
    }

    return ['Auto aspect ratio needs a start frame']
  }

  if (aspectAllowed({ preset, resolution: input.resolution, aspect })) {
    return []
  }

  const resolutions = preset.resolutions.filter((resolution) => {
    const size = preset.outputSizes?.[resolution]?.[aspect]

    return !isNil(size)
  })

  return [`Aspect ${aspect} is only available at ${resolutions.join(' or ')}`]
}

/** Missing and unconfigured models block with the catalog reason first. */
export function validateModelStatus(ctx: ValidationContext): RuleResult {
  if (ctx.modelStatus !== 'missing' && ctx.modelStatus !== 'no_provider') {
    return { errors: [], warnings: [] }
  }

  return { errors: [ctx.modelReason ?? 'Model unavailable'], warnings: [] }
}

export function validatePrompt(input: GenerationInput, preset: VideoPreset): RuleResult {
  const hasStartFrame = input.tab === 'frames' && Boolean(input.frames.start)

  return { errors: promptTextErrors({ input, preset, hasStartFrame }), warnings: [] }
}

/** Aspect availability, checked even for price-only settings. */
export function validateAspect(input: GenerationInput, preset: VideoPreset): RuleResult {
  const hasStartFrame = input.tab === 'frames' && Boolean(input.frames.start)

  return { errors: aspectErrors({ input, preset, hasStartFrame }), warnings: [] }
}

interface CheckFrameOrderParams extends ValidateFramesParams {
  errors: string[]
}

const checkRequiredFrames = (params: CheckFrameOrderParams): void => {
  const { input, preset, errors } = params

  if (preset.frames.startRequired === true && isNil(input.frames.start)) {
    errors.push('A first frame is required')
  }

  if (preset.frames.endRequired === true && isNil(input.frames.end)) {
    errors.push('A last frame is required')
  }
}

const checkFrameOrder = (params: CheckFrameOrderParams): void => {
  const { input, preset, errors } = params

  const hasEnd = isNonEmptyString(input.frames.end)
  const hasStart = isNonEmptyString(input.frames.start)

  if (hasEnd && !hasStart) {
    errors.push('Add a start frame first')
  }

  if (hasEnd && !preset.frames.end) {
    errors.push('End frame is not supported by this model')
  }
}

const checkFrameKind = (params: CheckFrameKindParams): void => {
  const { role, upload, errors } = params

  if (upload && upload.kind !== 'image') {
    errors.push(`${role} must be an image`)
  }
}

/** Never blocks the other tab, where the track is not sent. */
function checkAudioTrack(params: CheckFrameOrderParams): void {
  const { input, uploads, preset, errors } = params
  const id = input.frames.audio ?? null
  const upload = checkUpload({ id, role: 'Audio track', uploads, errors })

  if (isNonEmptyString(id) && preset.frames.audio !== true) {
    errors.push('An audio track is not supported by this model')
  }

  if (!isNil(upload) && upload.kind !== 'audio') {
    errors.push('Audio track must be an audio file')
  }
}

export function validateFrames(params: ValidateFramesParams): RuleResult {
  const { input, uploads, preset } = params
  const errors: string[] = []
  const isFramesTab = input.tab === 'frames'
  const hasStart = isNonEmptyString(input.frames.start)
  const hasEnd = isNonEmptyString(input.frames.end)

  checkRequiredFrames({ input, uploads, preset, errors })

  if (isFramesTab) {
    checkFrameOrder({ input, uploads, preset, errors })
    checkAudioTrack({ input, uploads, preset, errors })
  }

  const startUpload = checkUpload({
    id: input.frames.start,
    role: 'Start frame',
    uploads,
    errors,
  })

  if (isFramesTab) {
    checkFrameKind({ role: 'Start frame', upload: startUpload, errors })
  }

  const endUpload = checkUpload({
    id: input.frames.end,
    role: 'End frame',
    uploads,
    errors,
  })

  if (isFramesTab && hasStart && hasEnd) {
    checkFrameKind({ role: 'End frame', upload: endUpload, errors })
  }

  if (!isFramesTab) {
    return { errors, warnings: [] }
  }

  for (const upload of attachedMedia(input, uploads)) {
    if (upload.kind === 'image') {
      checkReferenceLimits({ upload, preset, errors })
    }
  }

  return { errors, warnings: [] }
}

export function validateLimits(params: ValidateWithContextParams): RuleResult {
  const { input, uploads, preset, ctx } = params
  const errors: string[] = []
  const warnings: ValidationIssue[] = []
  const attached = attachedMedia(input, uploads)

  for (const upload of attached) {
    if (upload.kind === 'image') {
      continue
    }

    const transport = resolveTransport({
      binding: primaryBinding(preset),
      kind: upload.kind,
      remoteConfigured: ctx.remoteConfigured ?? false,
    })

    if (transport !== 'base64') {
      continue
    }

    if (upload.sizeBytes > byteLimit) {
      const mb = Math.ceil(upload.sizeBytes / (1024 * 1024))

      errors.push(`Reference too large to send inline (${mb} MB, max ${MAX_INLINE_MEDIA_MB} MB)`)
    }
  }

  const isLowRes = attached.some((upload) => {
    return (
      upload.kind === 'image' &&
      !isNil(upload.width) &&
      !isNil(upload.height) &&
      Math.min(upload.width, upload.height) < LOW_RES_MIN_PX
    )
  })

  if (isLowRes) {
    warnings.push({ type: 'text', text: 'Low resolution input, output may look soft' })
  }

  const activeMax = ctx.activeMax ?? MAX_ACTIVE_JOBS

  if ((ctx.activeCount ?? 0) >= activeMax) {
    errors.push(`${activeMax} videos already generating. Wait for one to finish.`)
  }

  return { errors, warnings }
}

/** Uploads attached by the active tab, in rule order. */
function attachedMedia(input: GenerationInput, uploads: UploadsById): UploadItem[] {
  if (input.tab === 'references') {
    return input.references
      .map((id) => {
        return uploads[id]
      })
      .filter((upload): upload is UploadItem => {
        return Boolean(upload)
      })
  }

  const startId = input.frames.start
  const endId = input.frames.end
  let start: UploadItem | undefined

  if (isNonEmptyString(startId)) {
    start = uploads[startId]
  }

  let end: UploadItem | undefined

  if (isNonEmptyString(startId) && isNonEmptyString(endId)) {
    end = uploads[endId]
  }

  return [start, end].filter((upload): upload is UploadItem => {
    return Boolean(upload)
  })
}

function checkUpload(params: CheckUploadParams): UploadItem | null {
  const { id, role, uploads, errors } = params

  if (!isNonEmptyString(id)) {
    return null
  }

  const upload = uploads[id]

  if (isNil(upload) || upload.missing === true) {
    errors.push(missingFrameText(role))
  }

  if (isNil(upload)) {
    return null
  }

  return upload
}
