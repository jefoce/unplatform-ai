import { describe, expect, it } from 'vitest'

import {
  type ToolAvailability,
  toolAvailability,
  type ToolKind,
} from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

interface Case {
  label: string
  isVideo: boolean
  ancestry: ToolKind[]
}

function versionOf(id: string, parentId: string | null, toolId: string): EditVersion {
  return {
    id,
    parentId,
    toolId,
    file: `edits/record/${id}.png`,
    width: 100,
    height: 100,
    hasAlpha: false,
    label: toolId,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackWith(ancestry: ToolKind[]): { stack: EditStack; versionId: string } {
  const root = versionOf('root', null, 'original')

  const chain = ancestry.reduce<EditVersion[]>((versions, kind) => {
    const parent = versions.at(-1) ?? root
    const id = `${String(versions.length)}-${kind}`

    return [...versions, versionOf(id, parent.id, kind)]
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
    mask: state.mask.enabled,
  }
}

function reasonOf(state: ToolAvailability, kind: ToolKind): string | null {
  return state[kind].reason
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

const IMAGE_ENABLED: Record<string, Record<ToolKind, boolean>> = {
  'no tool yet': {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
  upscaled: {
    upscale: false,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
  'background removed': {
    upscale: true,
    remove_background: false,
    clean_up: true,
    restore: true,
    blur_background: false,
    smooth_motion: false,
    mask: true,
  },
  'background blurred': {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: false,
    smooth_motion: false,
    mask: true,
  },
  smoothed: {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
  masked: {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
  'cleaned up': {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
  restored: {
    upscale: true,
    remove_background: true,
    clean_up: true,
    restore: true,
    blur_background: true,
    smooth_motion: false,
    mask: true,
  },
}

const VIDEO_ENABLED: Record<string, Record<ToolKind, boolean>> = {
  'no tool yet': {
    upscale: true,
    remove_background: true,
    clean_up: false,
    restore: false,
    blur_background: false,
    smooth_motion: true,
    mask: false,
  },
  upscaled: {
    upscale: false,
    remove_background: true,
    clean_up: false,
    restore: false,
    blur_background: false,
    smooth_motion: true,
    mask: false,
  },
  'background removed': {
    upscale: true,
    remove_background: false,
    clean_up: false,
    restore: false,
    blur_background: false,
    smooth_motion: true,
    mask: false,
  },
  smoothed: {
    upscale: true,
    remove_background: true,
    clean_up: false,
    restore: false,
    blur_background: false,
    smooth_motion: false,
    mask: false,
  },
}

describe('toolAvailability image table', () => {
  it.each(IMAGE_ROWS)('matches every cell for $label', (row) => {
    const { stack, versionId } = stackWith(row.ancestry)
    const state = toolAvailability({ stack, versionId, isVideo: row.isVideo })

    expect(enabledMap(state)).toEqual(IMAGE_ENABLED[row.label])
  })

  it('uses the verbatim reasons', () => {
    const upscale = stackWith(['upscale'])
    const matting = stackWith(['remove_background'])
    const blurred = stackWith(['blur_background'])

    expect(reasonOf(toolAvailability({ ...upscale, isVideo: false }), 'upscale')).toBe(
      'Already upscaled',
    )

    expect(reasonOf(toolAvailability({ ...matting, isVideo: false }), 'remove_background')).toBe(
      'Background already removed',
    )

    expect(reasonOf(toolAvailability({ ...matting, isVideo: false }), 'blur_background')).toBe(
      'Background already removed',
    )

    expect(reasonOf(toolAvailability({ ...blurred, isVideo: false }), 'blur_background')).toBe(
      'Background already blurred',
    )
  })
})

describe('toolAvailability video table', () => {
  it.each(VIDEO_ROWS)('matches every cell for $label', (row) => {
    const { stack, versionId } = stackWith(row.ancestry)
    const state = toolAvailability({ stack, versionId, isVideo: row.isVideo })

    expect(enabledMap(state)).toEqual(VIDEO_ENABLED[row.label])
  })

  it('uses the verbatim motion reason', () => {
    const state = toolAvailability({ ...stackWith(['smooth_motion']), isVideo: true })

    expect(reasonOf(state, 'smooth_motion')).toBe('Motion already smoothed')
  })
})
