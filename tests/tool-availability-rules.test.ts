import { describe, expect, it } from 'vitest'

import { CLEAN_UP_MAX_SIZE } from '@/core/constants'
import {
  isCleanUpSizeAllowed,
  TOOL_ENCODER_LIMIT_REASON,
  type ToolAvailability,
  toolAvailability,
} from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'
import type { ToolKind } from '@/core/tools/tool-kind'

interface Case {
  label: string
  isVideo: boolean
  ancestry: ToolKind[]
}

function versionOf(
  id: string,
  parentId: string | null,
  toolId: string,
  side = 100,
  height = side,
): EditVersion {
  return {
    id,
    parentId,
    toolId,
    file: `edits/record/${id}.png`,
    width: side,
    height,
    hasAlpha: false,
    label: toolId,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackWith(
  ancestry: ToolKind[],
  side = 100,
  height = side,
): { stack: EditStack; versionId: string } {
  const root = versionOf('root', null, 'original', side, height)

  const chain = ancestry.reduce<EditVersion[]>((versions, kind) => {
    const parent = versions.at(-1) ?? root
    const id = `${String(versions.length)}-${kind}`

    return [...versions, versionOf(id, parent.id, kind, side, height)]
  }, [])

  const versions = [root, ...chain]
  const last = versions.at(-1) ?? root

  return {
    stack: { recordId: 'record', coverId: last.id, versions },
    versionId: last.id,
  }
}

function enabledMap(state: ToolAvailability): Record<ToolKind, boolean> {
  return {
    upscale: state.upscale.enabled,
    remove_background: state.remove_background.enabled,
    clean_up: state.clean_up.enabled,
    restore: state.restore.enabled,
    blur_background: state.blur_background.enabled,
    smooth_motion: state.smooth_motion.enabled,
    depth_map: state.depth_map.enabled,
    grade: state.grade.enabled,
    mask: state.mask.enabled,
  }
}

const IMAGE_ROWS: Case[] = [
  { label: 'no tool yet', isVideo: false, ancestry: [] },
  { label: 'upscaled', isVideo: false, ancestry: ['upscale'] },
  { label: 'background removed', isVideo: false, ancestry: ['remove_background'] },
  { label: 'background blurred', isVideo: false, ancestry: ['blur_background'] },
  { label: 'smoothed', isVideo: false, ancestry: ['smooth_motion'] },
  { label: 'masked', isVideo: false, ancestry: ['mask'] },
  { label: 'cleaned up', isVideo: false, ancestry: ['clean_up'] },
  { label: 'restored', isVideo: false, ancestry: ['restore'] },
]

const VIDEO_ROWS: Case[] = [
  { label: 'no tool yet', isVideo: true, ancestry: [] },
  { label: 'upscaled', isVideo: true, ancestry: ['upscale'] },
  { label: 'background removed', isVideo: true, ancestry: ['remove_background'] },
  { label: 'smoothed', isVideo: true, ancestry: ['smooth_motion'] },
]

const IMAGE_ENABLED: Record<ToolKind, boolean> = {
  upscale: true,
  remove_background: true,
  clean_up: true,
  restore: true,
  blur_background: true,
  smooth_motion: false,
  depth_map: true,
  grade: true,
  mask: true,
}

const VIDEO_ENABLED: Record<ToolKind, boolean> = {
  upscale: true,
  remove_background: true,
  clean_up: false,
  restore: true,
  blur_background: false,
  smooth_motion: true,
  depth_map: true,
  grade: true,
  mask: false,
}

describe('toolAvailability image table', () => {
  it.each(IMAGE_ROWS)('matches every cell for $label', (row) => {
    const { stack, versionId } = stackWith(row.ancestry)
    const state = toolAvailability({ stack, versionId, isVideo: row.isVideo })

    expect(enabledMap(state)).toEqual(IMAGE_ENABLED)
  })

  it('leaves a repeated tool available', () => {
    const state = toolAvailability({ ...stackWith(['remove_background']), isVideo: false })

    expect(state.remove_background.enabled).toBe(true)
    expect(state.blur_background.enabled).toBe(true)
  })
})

describe('toolAvailability video table', () => {
  it.each(VIDEO_ROWS)('matches every cell for $label', (row) => {
    const { stack, versionId } = stackWith(row.ancestry)
    const state = toolAvailability({ stack, versionId, isVideo: row.isVideo })

    expect(enabledMap(state)).toEqual(VIDEO_ENABLED)
  })

  it('leaves smooth motion available after smoothing', () => {
    const state = toolAvailability({ ...stackWith(['smooth_motion']), isVideo: true })

    expect(state.smooth_motion.enabled).toBe(true)
  })
})

describe('toolAvailability reasons', () => {
  it('uses the media reason for unsupported tools', () => {
    const image = toolAvailability({ ...stackWith([]), isVideo: false })
    const video = toolAvailability({ ...stackWith([]), isVideo: true })

    expect(image.smooth_motion.reason).toBe('Not available for images')
    expect(video.clean_up.reason).toBe('Not available for videos')
  })

  it('disables upscale above the encoder side limit', () => {
    const state = toolAvailability({ ...stackWith([], 40000, 100), isVideo: false })

    expect(state.upscale.enabled).toBe(false)
    expect(state.upscale.reason).toBe(TOOL_ENCODER_LIMIT_REASON)
  })

  it('blocks an upscale result over the pixel cap before the side limit', () => {
    const state = toolAvailability({ ...stackWith([], 16384, 4096), isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2])
  })

  it('disables Clean up above the measured pixel limit', () => {
    const state = toolAvailability({ ...stackWith([], 10304, 5760), isVideo: false })

    expect(state.clean_up.enabled).toBe(false)
    expect(state.clean_up.reason).toBe('Clean up works up to 5152×2880. Use a smaller version.')
  })

  it('keeps Clean up available at the verified size', () => {
    const state = toolAvailability({ ...stackWith([], 5152, 2880), isVideo: false })

    expect(state.clean_up.enabled).toBe(true)
    expect(state.clean_up.reason).toBe(null)
  })

  it('derives the Clean up pixel cap from the displayed size', () => {
    expect(isCleanUpSizeAllowed(CLEAN_UP_MAX_SIZE)).toBe(true)

    expect(
      isCleanUpSizeAllowed({
        width: CLEAN_UP_MAX_SIZE.width + 1,
        height: CLEAN_UP_MAX_SIZE.height,
      }),
    ).toBe(false)
  })
})
