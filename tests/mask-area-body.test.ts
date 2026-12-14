import { describe, expect, it } from 'vitest'

import { rewriteRefAreaPrompts } from '@/core/mask/area-body'
import type { MaskArea } from '@/core/mask/areas'
import { MASK_AREA_BLEND_TEXT } from '@/core/mask/prompt'

function area(id: string, refId: string | null, prompt: string | undefined): MaskArea {
  return {
    id,
    shape: 'brush',
    rect: { x: 0.1, y: 0.1, w: 0.4, h: 0.4 },
    maskFile: `mask-${id}`,
    refId,
    refVersionId: null,
    prompt,
    createdAt: '2026-12-14T00:00:00.000Z',
  }
}

describe('rewriteRefAreaPrompts', () => {
  it('turns a default reference body into the no-reference default', () => {
    const old = [area('a1', 'ref-1', '')]
    const next = [area('a1', null, '')]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(result[0]?.prompt).toBe('')
  })

  it('treats the label-specific and generic defaults as default', () => {
    const old = [
      area('a1', 'ref-1', 'blend in image 3 naturally, match light and perspective.'),
      area('a2', 'ref-1', MASK_AREA_BLEND_TEXT),
    ]

    const next = [area('a1', null, ''), area('a2', null, '')]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(
      result.map((entry) => {
        return entry.prompt
      }),
    ).toEqual(['', ''])
  })

  it('keeps custom words and drops the reference phrase', () => {
    const old = [area('a1', 'ref-1', 'blend in image 3 naturally, convert to snowman')]
    const next = [area('a1', null, 'blend in image 3 naturally, convert to snowman')]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(result[0]?.prompt).toBe('convert to snowman')
  })

  it('drops a body that only names the removed reference token', () => {
    const old = [area('a1', 'ref-1', 'image 3')]
    const next = [area('a1', null, 'image 3')]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(result[0]?.prompt).toBe('')
  })
})

describe('rewriteRefAreaPrompts renumbering', () => {
  it('regenerates a default body when an earlier reference is removed', () => {
    const old = [
      area('a1', 'ref-a', ''),
      area('a2', 'ref-b', 'blend in image 4 naturally, match light and perspective.'),
    ]

    const next = [area('a1', null, ''), area('a2', 'ref-b', old[1]?.prompt)]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(result[1]?.prompt).toBe('')
  })

  it('renumbers the remaining image tokens after one reference is removed', () => {
    const old = [
      area('a1', 'ref-a', 'make it snow using image 4'),
      area('a2', 'ref-b', 'blend in image 4 naturally, turn blue'),
    ]

    const next = [
      area('a1', null, 'make it snow using image 4'),
      area('a2', 'ref-b', 'blend in image 4 naturally, turn blue'),
    ]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: 'image {n}',
    })

    expect(result[0]?.prompt).toBe('make it snow using image 3')
    expect(result[1]?.prompt).toBe('blend in image 3 naturally, turn blue')
  })
})

describe('rewriteRefAreaPrompts custom labels', () => {
  it('keeps rewriting a plain image token under a custom label', () => {
    const old = [
      area('a1', 'ref-a', 'make it snow'),
      area('a2', 'ref-b', 'blend in image 4 naturally, turn blue'),
    ]

    const next = [
      area('a1', null, 'make it snow'),
      area('a2', 'ref-b', 'blend in image 4 naturally, turn blue'),
    ]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: '<Picture {n}>',
    })

    expect(result[1]?.prompt).toBe('blend in image 3 naturally, turn blue')
  })

  it('rewrites custom reference label tokens', () => {
    const old = [
      area('a1', 'ref-a', 'make it snow'),
      area('a2', 'ref-b', 'turn red using <Picture 4>'),
    ]

    const next = [
      area('a1', null, 'make it snow'),
      area('a2', 'ref-b', 'turn red using <Picture 4>'),
    ]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: '<Picture {n}>',
    })

    expect(result[1]?.prompt).toBe('turn red using <Picture 3>')
  })

  it('recognizes a default body in a custom reference label', () => {
    const body = 'blend in <Picture 4> naturally, match light and perspective.'
    const old = [area('a1', 'ref-a', ''), area('a2', 'ref-b', body)]
    const next = [area('a1', null, ''), area('a2', 'ref-b', body)]

    const result = rewriteRefAreaPrompts({
      oldAreas: old,
      newAreas: next,
      transport: 'guide',
      labelTemplate: '<Picture {n}>',
    })

    expect(result[1]?.prompt).toBe('')
  })
})
