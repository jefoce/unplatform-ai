import { describe, expect, it } from 'vitest'

import { toolAvailability } from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

function versionOf(
  id: string,
  parentId: string | null,
  toolId: string,
  label: string,
): EditVersion {
  return {
    id,
    parentId,
    toolId,
    file: `${id}.png`,
    width: 100,
    height: 100,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackOfScales(scales: number[]): { stack: EditStack; versionId: string } {
  const root = versionOf('root', null, 'original', 'Original')

  const chain = scales.reduce<EditVersion[]>((versions, scale) => {
    const parent = versions.at(-1) ?? root
    const id = `upscale-${String(versions.length)}`

    return [...versions, versionOf(id, parent.id, 'upscale-record', `Upscale ${String(scale)}x`)]
  }, [])

  const versions = [root, ...chain]
  const last = versions.at(-1) ?? root

  return {
    stack: { recordId: 'record', coverId: last.id, versions },
    versionId: last.id,
  }
}

describe('upscale factor rule', () => {
  it('offers 2x and 4x from the original', () => {
    const { stack, versionId } = stackOfScales([])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2, 4])
  })

  it('offers only 2x on a 2x version', () => {
    const { stack, versionId } = stackOfScales([2])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2])
  })

  it('disables upscale on a 4x version', () => {
    const { stack, versionId } = stackOfScales([4])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(false)
    expect(state.upscale.reason).toBe('Already at 4x')
    expect(state.upscale.scales).toEqual([])
  })

  it('measures the product across the ancestry', () => {
    const { stack, versionId } = stackOfScales([2, 2])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(false)
    expect(state.upscale.reason).toBe('Already at 4x')
  })
})
