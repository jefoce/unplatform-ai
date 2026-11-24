// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type MenuActions, menuEntries } from '@/features/history/actions/menu-entries'
import { ToolsMenu } from '@/features/tools/tools-menu'

function actions(): MenuActions {
  return {
    onRegenerate: vi.fn(),
    onReveal: vi.fn(),
    onDownload: vi.fn(),
    onReuse: vi.fn(),
    onRemove: vi.fn(),
    onCaptureLast: vi.fn(),
    onCaptureFirst: vi.fn(),
    onAddReference: vi.fn(),
    onCopyPrompt: vi.fn(),
    onCopySeed: vi.fn(),
    onExportVersions: vi.fn(),
    onTool: vi.fn(),
  }
}

afterEach(cleanup)

describe('ToolsMenu', () => {
  it('offers only upscale and background removal for video', () => {
    render(
      <ToolsMenu
        kind="video"
        hasUpscale
        hasMatting
        onSelectUpscale={vi.fn()}
        onSelectMatting={vi.fn()}
        onSelectMask={vi.fn()}
      />,
    )

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(['Upscale', 'Remove background'])
  })

  it('lists the three tool roles', () => {
    render(
      <ToolsMenu
        kind="image"
        hasUpscale
        hasMatting
        onSelectUpscale={vi.fn()}
        onSelectMatting={vi.fn()}
        onSelectMask={vi.fn()}
      />,
    )

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(['Upscale', 'Remove background', 'Mask'])
  })

  it('reports the chosen role', () => {
    const onSelectMask = vi.fn()

    render(
      <ToolsMenu
        kind="image"
        hasUpscale
        hasMatting
        onSelectUpscale={vi.fn()}
        onSelectMatting={vi.fn()}
        onSelectMask={onSelectMask}
      />,
    )

    fireEvent.click(screen.getByRole('menuitem', { name: 'Mask' }))

    expect(onSelectMask).toHaveBeenCalledOnce()
  })
})

describe('menuEntries', () => {
  it('keeps one Tools submenu and no Edit submenu', () => {
    const entries = menuEntries({
      isVideo: false,
      isImage: true,
      isCompleted: true,
      hasFullVideoRefs: false,
      versionCount: 1,
      revealLabel: 'Reveal',
      actions: actions(),
      stop: null,
    })

    expect(
      entries.some((entry) => {
        return entry.key === 'edit'
      }),
    ).toBe(false)

    const tools = entries.find((entry) => {
      return entry.key === 'tools'
    })

    if (isNil(tools) || !('entries' in tools)) {
      throw new Error('The Tools submenu is missing')
    }

    expect(tools.entries).toHaveLength(7)

    expect(
      tools.entries.map((entry) => {
        return entry.label
      }),
    ).toEqual([
      'Upscale',
      'Remove background',
      'Clean up',
      'Restore',
      'Blur background',
      'Smooth motion',
      'Mask',
    ])
  })
})

describe('video menuEntries', () => {
  it('keeps every tool for a completed video and disables it with the core reason', () => {
    const entries = menuEntries({
      isVideo: true,
      isImage: false,
      isCompleted: true,
      hasFullVideoRefs: false,
      versionCount: 1,
      revealLabel: 'Reveal',
      actions: actions(),
      stop: null,
      availability: {
        upscale: { enabled: true, reason: null },
        remove_background: { enabled: true, reason: null },
        clean_up: { enabled: false, reason: 'Clean up is for images' },
        restore: { enabled: false, reason: 'Restore is for images' },
        blur_background: { enabled: false, reason: 'Blur is for images' },
        smooth_motion: { enabled: true, reason: null },
        mask: { enabled: false, reason: 'Mask needs an image' },
      },
    })

    const tools = entries.find((entry) => {
      return entry.key === 'tools'
    })

    if (isNil(tools) || !('entries' in tools)) {
      throw new Error('The video Tools submenu is missing')
    }

    expect(
      tools.entries.map((entry) => {
        return entry.label
      }),
    ).toEqual([
      'Upscale',
      'Remove background',
      'Clean up',
      'Restore',
      'Blur background',
      'Smooth motion',
      'Mask',
    ])

    const cleanUp = tools.entries.find((entry) => {
      return entry.key === 'clean_up'
    })

    expect(cleanUp?.isDisabled).toBe(true)
    expect(cleanUp?.reason).toBe('Clean up is for images')
  })
})
