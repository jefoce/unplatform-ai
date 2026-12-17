import { describe, expect, it } from 'vitest'

import {
  CleanUpToolInputSchema,
  ToolInputSchemaByRole,
  ToolInputsSchema,
} from '@/core/tools/tool-inputs'

const LEGACY_MASK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'
const MASK_ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3400'

describe('clean up tool inputs', () => {
  it('parses the legacy mask data URL', () => {
    const inputs = CleanUpToolInputSchema.parse({ engine: 'fast', mask: LEGACY_MASK })

    expect(inputs).toEqual({ engine: 'fast', mask: LEGACY_MASK })
  })

  it('parses the current mask id', () => {
    const inputs = CleanUpToolInputSchema.parse({ engine: 'quality', maskId: MASK_ID })

    expect(inputs).toEqual({ engine: 'quality', maskId: MASK_ID })
  })

  it('parses the legacy fixture through the tool inputs union', () => {
    const inputs = ToolInputsSchema.parse({ engine: 'fast', mask: LEGACY_MASK })

    expect(inputs).toEqual({ engine: 'fast', mask: LEGACY_MASK })
  })

  it('rejects inputs without a mask or a mask id', () => {
    expect(CleanUpToolInputSchema.safeParse({ engine: 'fast' }).success).toBe(false)
  })

  it('rejects unknown keys on one tool instead of treating them as another tool', () => {
    expect(
      CleanUpToolInputSchema.safeParse({ engine: 'fast', maskId: MASK_ID, scale: 2 }).success,
    ).toBe(false)

    expect(ToolInputsSchema.safeParse({ scale: 2, maskId: MASK_ID }).success).toBe(false)
  })

  it('rejects a mask on the upscale role', () => {
    expect(
      ToolInputSchemaByRole.upscale.safeParse({ scale: 2, maskId: MASK_ID, engine: 'fast' })
        .success,
    ).toBe(false)

    expect(
      ToolInputSchemaByRole.upscale.safeParse({ engine: 'fast', maskId: MASK_ID }).success,
    ).toBe(false)
  })
})
