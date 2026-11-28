import { describe, expect, it } from 'vitest'

import { TOOL_ENCODER_LIMIT_REASON, toolAvailability } from '@/core/edits/tool-availability'
import type { EditStack, EditVersion } from '@/core/schemas/edit-stack'

interface VersionParams {
  id: string
  parentId: string | null
  toolId: string
  label: string
  side: number
}

function versionOf(params: VersionParams): EditVersion {
  const { id, parentId, toolId, label, side } = params

  return {
    id,
    parentId,
    toolId,
    file: `${id}.png`,
    width: side,
    height: side,
    hasAlpha: false,
    label,
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }
}

function stackOfScales(sides: number[]): { stack: EditStack; versionId: string } {
  const root = versionOf({
    id: 'root',
    parentId: null,
    toolId: 'original',
    label: 'Original',
    side: 100,
  })

  const chain = sides.reduce<EditVersion[]>((versions, side, index) => {
    const parent = versions.at(-1) ?? root
    const id = `upscale-${String(index)}`

    return [
      ...versions,
      versionOf({ id, parentId: parent.id, toolId: 'upscale-record', label: 'Upscale', side }),
    ]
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

  it('offers 2x and 4x on a 2x version', () => {
    const { stack, versionId } = stackOfScales([200])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2, 4])
  })

  it('offers 2x and 4x on a 4x version', () => {
    const { stack, versionId } = stackOfScales([400])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2, 4])
  })

  it('does not measure the product across the ancestry', () => {
    const { stack, versionId } = stackOfScales([200, 400])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2, 4])
  })

  it('drops 4x when only the 2x output fits the encoder', () => {
    const { stack, versionId } = stackOfScales([20000])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(true)
    expect(state.upscale.scales).toEqual([2])
  })

  it('disables upscale above the encoder side limit', () => {
    const { stack, versionId } = stackOfScales([40000])
    const state = toolAvailability({ stack, versionId, isVideo: false })

    expect(state.upscale.enabled).toBe(false)
    expect(state.upscale.reason).toBe(TOOL_ENCODER_LIMIT_REASON)
    expect(state.upscale.scales).toEqual([])
  })
})

describe('user upscale stack', () => {
  it('keeps every repeated upscale available', () => {
    const v1 = versionOf({
      id: 'v1',
      parentId: null,
      toolId: 'original',
      label: 'Original',
      side: 100,
    })

    const v2 = versionOf({
      id: 'v2',
      parentId: v1.id,
      toolId: 'upscale-record',
      label: 'Upscale 2x',
      side: 200,
    })

    const v3 = versionOf({
      id: 'v3',
      parentId: v2.id,
      toolId: 'upscale-record',
      label: 'Upscale 2x',
      side: 400,
    })

    const v4 = versionOf({
      id: 'v4',
      parentId: v3.id,
      toolId: 'upscale-record',
      label: 'Upscale 2x',
      side: 800,
    })

    const stack: EditStack = { recordId: 'record', coverId: v2.id, versions: [v1, v2, v3, v4] }

    for (const versionId of [v2.id, v3.id, v4.id, null]) {
      const state = toolAvailability({ stack, versionId, isVideo: false })

      expect(state.upscale.enabled).toBe(true)
      expect(state.upscale.scales).toEqual([2, 4])
    }
  })
})
