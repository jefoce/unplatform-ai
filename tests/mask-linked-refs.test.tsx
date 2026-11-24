// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { MaskLinkedRefs } from '@/features/generator/references/MaskLinkedRefs'

import { upload, uploadsOf } from './helpers/validation-fixtures'

const refs = ['image-1', 'image-2', 'image-3', 'image-4', 'image-5'].map((id) => {
  return upload(id, 'image')
})

afterEach(() => {
  cleanup()
})

describe('mask linked refs', () => {
  it('shows four quarters and an overflow count for five links', () => {
    const { container } = render(
      <MaskLinkedRefs
        refIds={refs.map((r) => {
          return r.id
        })}
        uploadsById={uploadsOf(...refs)}
      />,
    )

    const quad = container.querySelector('[data-mask-linked-refs]')
    const quarters = quad?.children ?? []

    expect(quad?.className).toContain('size-16')
    expect(quarters).toHaveLength(4)
    expect(quarters[3]?.textContent).toBe('+2')
    expect(quarters[3]?.className).toContain('bg-black/60')
  })

  it('turns every image quarter into a preview with no remove control', () => {
    const { container } = render(
      <MaskLinkedRefs
        refIds={refs.slice(0, 2).map((r) => {
          return r.id
        })}
        uploadsById={uploadsOf(...refs.slice(0, 2))}
      />,
    )

    const quad = container.querySelector('[data-mask-linked-refs]')
    const quarters = quad?.querySelectorAll('button') ?? []

    expect(quarters).toHaveLength(2)

    for (const quarter of quarters) {
      const overlay = quarter.querySelector('[class~="bg-black/50"]')

      expect(quarter.className).toContain('group/quarter')
      expect(quarter.querySelector('svg')).toBeTruthy()
      expect(overlay?.classList.contains('bg-black/50')).toBe(true)
    }

    expect(container.querySelector('[aria-label^="Remove"]')).toBeNull()
  })

  it('renders nothing when no refs are linked', () => {
    const { container } = render(<MaskLinkedRefs refIds={[]} uploadsById={{}} />)

    expect(container.querySelector('[data-mask-linked-refs]')).toBeNull()
  })
})
