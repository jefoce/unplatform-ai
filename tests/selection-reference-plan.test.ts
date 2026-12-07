import { describe, expect, it } from 'vitest'

import { referenceCapReason, referencePlan } from '@/features/history/selection/reference-plan'

import { imageItemsOf } from './helpers/image-history'

const items = imageItemsOf(['one', 'two', 'three'])

describe('reference plan', () => {
  it('keeps selection order and adds only the free slots', () => {
    const plan = referencePlan({ items, free: 1, max: 3, modelTitle: 'Nano Banana' })

    expect(
      plan.targets.map((item) => {
        return item.id
      }),
    ).toEqual(['one'])

    expect(plan.toast).toBe('Added 1 of 3. Nano Banana takes up to 3 references.')
  })

  it('adds both images with one success toast when a 4-slot model has room', () => {
    const pair = imageItemsOf(['one', 'two'])
    const plan = referencePlan({ items: pair, free: 4, max: 4, modelTitle: 'Wan 2.5' })

    expect(
      plan.targets.map((item) => {
        return item.id
      }),
    ).toEqual(['one', 'two'])

    expect(plan.toast).toBe('Added 2 as references.')
  })

  it('shows the cap toast when one free slot meets two images', () => {
    const pair = imageItemsOf(['one', 'two'])
    const plan = referencePlan({ items: pair, free: 1, max: 1, modelTitle: 'Nano Banana' })

    expect(
      plan.targets.map((item) => {
        return item.id
      }),
    ).toEqual(['one'])

    expect(plan.toast).toBe('Added 1 of 2. Nano Banana takes up to 1 references.')
  })

  it('reports a model that takes no references', () => {
    expect(referenceCapReason({ kind: 'image', max: 0, free: 0, isMask: false })).toBe(
      'This model does not take image references',
    )
  })

  it('uses the mask wording only while a mask is the surface', () => {
    expect(referenceCapReason({ kind: 'image', max: 0, free: 0, isMask: true })).toBe(
      "This model can't use reference images for masks",
    )
  })

  it('reports the cap when every reference slot is taken', () => {
    expect(referenceCapReason({ kind: 'image', max: 4, free: 0, isMask: false })).toBe(
      'This model takes up to 4 references.',
    )
  })

  it('has no reason while a slot is free', () => {
    expect(referenceCapReason({ kind: 'image', max: 4, free: 1, isMask: false })).toBeNull()
  })
})
