// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { parseAspect } from '@/core/media/geometry'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { DetailsPanel } from '@/features/history/details/DetailsPanel'
import { DetailsSettings } from '@/features/history/details/DetailsSettings'
import { RatioIcon } from '@/ui/RatioIcon'

import { imageItem } from './helpers/image-details-fixture'

vi.mock('@/lib/api/tools', async () => {
  const actual = await vi.importActual('@/lib/api/tools')

  return { ...actual, listTools: vi.fn().mockResolvedValue([]) }
})

vi.mock('@/lib/fetcher', () => {
  return {
    apiPost: vi.fn(),
    apiPatch: vi.fn(),
    apiDelete: vi.fn(),
    fetcher: vi.fn(),
    ApiError: class ApiError extends Error {
      status = 0
    },
  }
})

vi.mock('@/lib/platform', () => {
  return {
    platform: { confirm: vi.fn(), saveVideo: vi.fn(), saveVideos: vi.fn() },
  }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

class Observer {
  observe() {}
  disconnect() {}
}

function record(aspectRatio: GenerationRecord['input']['aspectRatio']): GenerationRecord {
  return {
    id: 'ratio',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    input: {
      presetId: 'seedance-2.0',
      tab: 'references',
      prompt: 'Prompt',
      audio: true,
      duration: 4,
      aspectRatio,
      resolution: '1080p',
      quality: null,
      frames: { start: null, end: null },
      references: [],
      seed: null,
    },
    preset: { id: 'seedance-2.0', title: 'Seedance', slug: 'seedance' },
    inputsSnapshot: {},
    seedUsed: 1,
    favorite: false,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      pricePerSec: 0,
      priceSource: 'mock',
      estimatedUsd: 0,
      actualUsd: 0,
      isByok: false,
      billed: true,
    },
    output: { video: 'ratio.mp4', preview: 'ratio.preview.png' },
  }
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', Observer)
  vi.stubGlobal('IntersectionObserver', Observer)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function ratioBox(chip: HTMLElement): HTMLElement {
  const box = chip.querySelector('.border')

  expect(box).not.toBeNull()

  return box as HTMLElement
}

function iconClasses(icon: Element | null | undefined): string {
  return icon?.getAttribute('class') ?? ''
}

function expectRatioGray(chip: HTMLElement) {
  expect(iconClasses(ratioBox(chip).parentElement)).toContain('text-fg-2')
}

describe('video details chips', () => {
  it('draws the resolution chip with Monitor and the aspect chip at the real ratio', () => {
    render(<DetailsSettings record={record('16:9')} />)

    const resolution = screen.getByText('1080p')
    const aspect = screen.getByText('16:9')

    expect(resolution.querySelector('svg.lucide-monitor')).not.toBeNull()
    expect(ratioBox(aspect).className).toContain('border')
  })

  it('colors every chip icon, aspect box included, in text-fg-2', () => {
    const { container } = render(<DetailsSettings record={record('16:9')} />)
    const icons = [...container.querySelectorAll('svg')]

    expect(icons).toHaveLength(3)

    for (const icon of icons) {
      expect(iconClasses(icon)).toContain('text-fg-2')
    }

    expectRatioGray(screen.getByText('16:9'))
  })

  it('keeps the full Audio on and Audio off labels with speaker icons', () => {
    const base = record('16:9')
    const { rerender } = render(<DetailsSettings record={base} />)

    expect(screen.getByText('Audio on').querySelector('svg.lucide-volume-2')).not.toBeNull()

    rerender(<DetailsSettings record={{ ...base, input: { ...base.input, audio: false } }} />)

    expect(screen.getByText('Audio off').querySelector('svg.lucide-volume-x')).not.toBeNull()
  })
})

describe('RatioIcon', () => {
  it.each(['1:1', '16:9', '9:16', '21:9'])(
    'draws %s at its parsed ratio inside the 14px box',
    (ratio) => {
      const { container } = render(<RatioIcon ratio={ratio} />)
      const square = container.firstElementChild as HTMLElement
      const box = square.firstElementChild as HTMLElement
      const sides = parseAspect(ratio)

      expect(sides).not.toBeNull()

      const [width, height] = sides as [number, number]
      const drawn = Number.parseFloat(box.style.width) / Number.parseFloat(box.style.height)

      expect(Math.abs(drawn - width / height)).toBeLessThanOrEqual(0.02)
      expect(Number.parseFloat(box.style.width)).toBeLessThanOrEqual(14)
      expect(Number.parseFloat(box.style.height)).toBeLessThanOrEqual(14)
    },
  )
})

describe('image details chips', () => {
  it('uses Monitor for the resolution and a ratio box for the aspect', () => {
    render(
      <DetailsPanel
        item={imageItem({
          presetId: 'gemini-3.1-flash-image',
          title: 'Nano Banana 2',
          resolution: '1K',
        })}
      />,
    )

    const resolution = screen.getByText('1K')

    expect(resolution.querySelector('svg.lucide-monitor')).not.toBeNull()
    expect(ratioBox(screen.getByText('1:1')).className).toContain('border')
  })

  it('uses Sparkles for quality and Layers2 for background', () => {
    render(<DetailsPanel item={imageItem()} />)

    expect(screen.getByText('Extra High').querySelector('svg.lucide-sparkles')).not.toBeNull()
    expect(screen.getByText('Transparent').querySelector('svg.lucide-layers-2')).not.toBeNull()
  })

  it('colors every chip icon, aspect box included, in text-fg-2', () => {
    render(<DetailsPanel item={imageItem({ resolution: '1K' })} />)

    const aspect = screen.getByText('1:1')
    const row = aspect.parentElement as HTMLElement
    const icons = [...row.querySelectorAll('svg')]

    expect(icons).toHaveLength(3)

    for (const icon of icons) {
      expect(iconClasses(icon)).toContain('text-fg-2')
    }

    expectRatioGray(aspect)
  })
})
