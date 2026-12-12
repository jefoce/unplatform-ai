import { describe, expect, it } from 'vitest'

import { DEFAULT_MODEL_ID_BY_ROLE } from '@/core/models/model-types'
import { TOOL_MODEL_MISSING_ERROR } from '@/core/tools/tool-types'
import { findBuiltinModelForRole } from '@/server/models/manifest'

describe('tool model fallback', () => {
  it('keeps the shared prefix for a missing model', () => {
    expect(TOOL_MODEL_MISSING_ERROR).toBe('model_missing')
  })

  it('uses the role default when no id is selected', () => {
    expect(findBuiltinModelForRole({ role: 'upscale' })?.id).toBe('realesr-x4v3')
    expect(findBuiltinModelForRole({ role: 'matting' })?.id).toBe('u2net')
    expect(findBuiltinModelForRole({ role: 'segment' })?.id).toBe('sam2-tiny')
    expect(findBuiltinModelForRole({ role: 'depth' })?.id).toBe('depth-anything-3-small')

    expect(DEFAULT_MODEL_ID_BY_ROLE).toEqual({
      upscale: 'realesr-x4v3',
      matting: 'u2net',
      segment: 'sam2-tiny',
      depth: 'depth-anything-3-small',
    })
  })

  it('resolves an explicit tier inside the role', () => {
    expect(findBuiltinModelForRole({ role: 'upscale', modelId: 'realesr-anime6b' })?.id).toBe(
      'realesr-anime6b',
    )
  })

  it('rejects an unknown id and an id from another role', () => {
    expect(findBuiltinModelForRole({ role: 'upscale', modelId: 'missing' })).toBeNull()
    expect(findBuiltinModelForRole({ role: 'upscale', modelId: 'u2net' })).toBeNull()
  })
})
