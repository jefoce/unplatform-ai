// @vitest-environment jsdom
import { useRef } from 'react'
import { cleanup, render, screen } from '@testing-library/react'
import { noop } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ReferencesBox } from '@/features/generator/references/ReferencesBox'
import { useGeneratorStore } from '@/features/generator/store/store'
import { ImageReferences } from '@/features/image-generator/ImageReferences'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { MediaSlotThumb } from '@/features/shared/references/MediaSlotThumb'
import { ReferenceDropTarget } from '@/features/shared/references/ReferenceDropTarget'
import { formatSecondsExact } from '@/lib/format'

import { Observer } from './helpers/history'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const image = upload('shared-ref-image', 'image')

function DropHarness() {
  const ref = useRef<HTMLDivElement>(null)

  return (
    <ReferenceDropTarget containerRef={ref} onDrop={noop}>
      <div ref={ref} data-drop-child />
    </ReferenceDropTarget>
  )
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)

  useGeneratorStore.setState({
    presetId: 'wan-3.0',
    tab: 'references',
    references: [image.id],
    uploadsById: uploadsOf(image),
  })

  useImageGeneratorStore.setState({
    presetId: 'gemini-3.1-flash-image',
    references: [image.id],
    uploadsById: uploadsOf(image),
    maskPrimaryImageId: null,
    maskDoc: null,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('shared reference parts', () => {
  it('renders the drop target headless around its child', () => {
    const view = render(<DropHarness />)

    expect(view.container.firstElementChild?.hasAttribute('data-drop-child')).toBe(true)
  })

  it('keeps the video reference grid layout without an extra wrapper', () => {
    const view = render(<ReferencesBox />)
    const box = view.container.firstElementChild

    expect(box?.hasAttribute('data-references-box')).toBe(true)
    expect(box?.querySelector('.grid-cols-4')).not.toBeNull()
  })

  it('keeps the image reference row layout without an extra wrapper', () => {
    const view = render(<ImageReferences />)
    const row = view.container.firstElementChild

    expect(row?.hasAttribute('data-image-references')).toBe(true)
    expect(row?.classList.contains('flex')).toBe(true)
    expect(row?.classList.contains('h-16')).toBe(true)
    expect(row?.classList.contains('items-start')).toBe(true)
    expect(row?.classList.contains('gap-2')).toBe(true)
  })

  it('shares the media slot thumb broken and duration states', () => {
    const onRelink = vi.fn()
    const onRemove = vi.fn()

    const view = render(
      <MediaSlotThumb
        media={{ audioSrc: '', imageSrc: null, videoDuration: 5 }}
        name="Clip"
        previewLabel="Clip"
        isAudio={false}
        isBroken={false}
        isMissing={false}
        isOpenable={false}
        isPreviewShown={false}
      />,
    )

    expect(screen.getByText(formatSecondsExact(5))).toBeDefined()

    view.rerender(
      <MediaSlotThumb
        media={{ audioSrc: '', imageSrc: null, videoDuration: 5 }}
        name="Clip"
        previewLabel="Clip"
        isAudio={false}
        isBroken
        isMissing
        isOpenable={false}
        isPreviewShown={false}
        onRelink={onRelink}
        onRemove={onRemove}
      />,
    )

    expect(screen.getByText('File missing')).toBeDefined()
    expect(screen.queryByText(formatSecondsExact(5))).toBeNull()
    expect(document.querySelector('[data-broken-overlay] [data-broken-title]')).not.toBeNull()
  })
})
