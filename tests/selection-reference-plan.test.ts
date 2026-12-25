import { describe, expect, it, vi } from 'vitest'

import {
  addReferenceBatch,
  referenceBatchText,
  referenceCapReason,
} from '@/features/history/selection/reference-plan'
import type { ReferenceOutcome } from '@/features/shared/reference-outcome'
import type { HistoryItem } from '@/lib/feed/history-item'

import { imageItemsOf } from './helpers/image-history'

const items = imageItemsOf(['one', 'two', 'three'])

function outcomes(...list: ReferenceOutcome[]) {
  const queue = [...list]

  return vi.fn(async () => {
    return queue.shift() ?? 'failed'
  })
}

interface RunParams {
  add: (item: HistoryItem) => Promise<ReferenceOutcome>
  max?: number
}

async function run(params: RunParams) {
  const { add, max = 3 } = params
  const batch = await addReferenceBatch(items, add)
  const text = referenceBatchText({ batch, total: items.length, max, modelTitle: 'Nano Banana' })

  return { batch, text }
}

describe('reference batch', () => {
  it('counts a full success once', async () => {
    const { batch, text } = await run({ add: outcomes('added', 'added', 'added') })

    expect(batch.doneIds).toEqual(['one', 'two', 'three'])
    expect(text).toBe('Added 3 as references.')
  })

  it('goes on after an attached item, which takes no slot', async () => {
    const { batch, text } = await run({ add: outcomes('already-attached', 'added', 'blocked') })

    expect(batch.doneIds).toEqual(['one', 'two'])

    expect(text).toBe('Added 1 of 3. 1 already attached. Nano Banana takes up to 3 references.')
  })

  it('stops at a cancel and keeps the rest selected', async () => {
    const add = outcomes('cancelled', 'added')
    const { batch, text } = await run({ add })

    expect(add).toHaveBeenCalledTimes(1)
    expect(batch.doneIds).toEqual([])
    expect(text).toBeNull()
  })

  it('reports failures and never claims them as added', async () => {
    const { batch, text } = await run({ add: outcomes('failed', 'failed', 'failed') })

    expect(batch.doneIds).toEqual([])
    expect(text).toBe('Added 0 of 3. 3 failed.')
  })
})

describe('reference cap reason', () => {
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
