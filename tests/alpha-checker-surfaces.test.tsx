// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { canCarryAlpha } from '@/core/media/media-kinds'
import type { EditVersion } from '@/core/schemas/edit-stack'
import { ReferenceVersionRow } from '@/features/media-picker/references/ReferenceVersionRow'
import { MediaTilePreview } from '@/features/media-picker/tiles/MediaTilePreview'
import { MattingPreview } from '@/features/preview/MattingPreview'
import { MaskStageContent } from '@/features/tools/mask/mask-stage-content'

const ALPHA_VERSION: EditVersion = {
  id: 'v2',
  parentId: 'v1',
  toolId: 'mask',
  file: 'a.png',
  width: 100,
  height: 100,
  hasAlpha: true,
  label: 'Masked',
  createdAt: '2026-01-01T00:00:00.000Z',
  status: 'completed',
}

function hasChecker(): boolean {
  return document.querySelector('[data-alpha-checker]') !== null
}

afterEach(() => {
  cleanup()
})

describe('canCarryAlpha', () => {
  it('accepts png and webp images', () => {
    expect(canCarryAlpha('shot.png')).toBe(true)
    expect(canCarryAlpha('shot.webp')).toBe(true)
  })

  it('rejects opaque formats and non images', () => {
    expect(canCarryAlpha('shot.jpg')).toBe(false)
    expect(canCarryAlpha('clip.mp4')).toBe(false)
  })
})

describe('picker tile checker', () => {
  it('shows the checker for an alpha image', () => {
    render(<MediaTilePreview kind="image" thumbSrc="/thumb" hasAlpha />)

    expect(hasChecker()).toBe(true)
  })

  it('shows no checker for an opaque image', () => {
    render(<MediaTilePreview kind="image" thumbSrc="/thumb" hasAlpha={false} />)

    expect(hasChecker()).toBe(false)
  })
})

describe('matting preview checker', () => {
  it('shows the checker on the alpha result', () => {
    render(<MattingPreview kind="image" recordId="r1" versionId="v2" stamp={1} />)

    expect(hasChecker()).toBe(true)
  })
})

describe('version thumb checker', () => {
  it('shows the checker for an alpha version', () => {
    render(
      <ReferenceVersionRow
        recordId="r1"
        row={{ version: ALPHA_VERSION, number: 1, label: 'Masked' }}
        isUsed={false}
        onHover={() => {}}
        onHoverEnd={() => {}}
        onSelect={() => {}}
      />,
    )

    expect(hasChecker()).toBe(true)
  })

  it('shows no checker for an opaque version', () => {
    render(
      <ReferenceVersionRow
        recordId="r1"
        row={{ version: { ...ALPHA_VERSION, hasAlpha: false }, number: 1, label: 'Masked' }}
        isUsed={false}
        onHover={() => {}}
        onHoverEnd={() => {}}
        onSelect={() => {}}
      />,
    )

    expect(hasChecker()).toBe(false)
  })
})

describe('mask editor checker', () => {
  it('shows the checker behind an alpha source', () => {
    render(
      <MaskStageContent
        box={{ left: 0, top: 0, width: 100, height: 100 }}
        imageSrc="/image"
        transform="none"
        displayScale={1}
        radius={10}
        hardness={1}
        ghost={null}
        hasAlpha
      >
        <span />
      </MaskStageContent>,
    )

    expect(hasChecker()).toBe(true)
  })
})
