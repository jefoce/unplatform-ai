// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { isNil, map, without } from 'lodash-es'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { type ToolAvailability } from '@/core/edits/tool-availability'
import { toolKindsForMedia } from '@/core/tools/tool-catalog'
import { TOOL_KINDS, type ToolKind } from '@/core/tools/tool-kind'
import { toolRows } from '@/features/generator/model/picker-groups'
import { type MenuActions, menuEntries } from '@/features/history/actions/menu-entries'
import { TOOL_PANELS } from '@/features/tools/panels/registry'
import { ALL_ENABLED_TOOLS, toolMenuItems } from '@/features/tools/tool-menu-items'
import { ToolsMenu } from '@/features/tools/ToolsMenu'

import { IMAGE_MENU_LABELS, VIDEO_MENU_LABELS } from './helpers/tool-menu-labels'

function actions(): MenuActions {
  return {
    onRegenerate: vi.fn(),
    onReveal: vi.fn(),
    onDownload: vi.fn(),
    onCopy: vi.fn(),
    onReuse: vi.fn(),
    onRemove: vi.fn(),
    onCaptureLast: vi.fn(),
    onCaptureFirst: vi.fn(),
    onCopyPrompt: vi.fn(),
    onCopySeed: vi.fn(),
    onExportVersions: vi.fn(),
    onTool: vi.fn(),
    onTimeline: vi.fn(),
  }
}

afterEach(cleanup)

describe('tool menu source list', () => {
  it('keeps the tools in each media source list', () => {
    const imageKinds = toolMenuItems({ isVideo: false }).map((item) => {
      return item.kind
    })

    const videoKinds = toolMenuItems({ isVideo: true }).map((item) => {
      return item.kind
    })

    expect(imageKinds).toEqual([
      'upscale',
      'remove_background',
      'clean_up',
      'restore',
      'blur_background',
      'depth_map',
      'mask',
    ])

    expect(videoKinds).toEqual([
      'upscale',
      'remove_background',
      'restore',
      'smooth_motion',
      'depth_map',
    ])
  })
})

/**
 * Menus that list every tool kind. The selection bar is a fixed batch action
 * set, not a tool menu, so the every-tool-in-every-menu check skips it.
 */
const TOOL_MENU_SURFACES = ['picker', 'card-menu', 'viewer-menu'] as const

const SELECTION_BAR_EXEMPT_REASON = 'The selection bar is a fixed batch action set, not a tool menu'

describe('tool registry surfaces', () => {
  it(SELECTION_BAR_EXEMPT_REASON, () => {
    expect(TOOL_MENU_SURFACES).not.toContain('selection-bar')
  })

  for (const media of ['image', 'video'] as const) {
    it(`lists every ${media} tool in each menu that offers tools`, () => {
      const all = toolKindsForMedia(media)
      // Adjust has a button and a menu row of its own beside Tools.
      const expected = without(all, 'grade')

      const isVideo = media === 'video'
      const availability: ToolAvailability = { ...ALL_ENABLED_TOOLS }

      expect(
        toolMenuItems({ isVideo }).map((item) => {
          return item.kind
        }),
      ).toEqual(expected)

      // Mask edit has its own entry point, so the prompt bar picker leaves it out.
      expect(
        toolRows(media).map((row) => {
          return row.toolKind
        }),
      ).toEqual(
        all.filter((kind) => {
          return kind !== 'mask'
        }),
      )

      const entries = menuEntries({
        isVideo,
        isImage: !isVideo,
        isCompleted: true,
        versionCount: 1,
        revealLabel: 'Reveal',
        actions: actions(),
        stop: null,
        availability,
      })

      const tools = entries.find((entry) => {
        return entry.key === 'tools'
      })

      expect(map(entries, 'key').join()).toContain('tools,grade')

      if (isNil(tools) || !('entries' in tools)) {
        throw new Error(`The ${media} Tools submenu is missing`)
      }

      expect(
        tools.entries.map((entry) => {
          return entry.key
        }),
      ).toEqual([...expected, ...(isVideo ? ['sound'] : [])])
    })
  }
})

describe('tool panel registry', () => {
  it('registers a panel or an editor for every tool kind', () => {
    // Mask, clean up and grade open editors and have no panel entry.
    const editorKinds: ToolKind[] = ['clean_up', 'grade', 'mask']

    for (const kind of TOOL_KINDS) {
      const hasPanel = !isNil(TOOL_PANELS[kind])
      const isEditor = editorKinds.includes(kind)

      expect(hasPanel || isEditor).toBe(true)
    }
  })
})

describe('ToolsMenu', () => {
  it('offers upscale, background removal, smooth motion, depth and grade for video', () => {
    render(<ToolsMenu isVideo availability={ALL_ENABLED_TOOLS} onSelect={vi.fn()} />)

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(VIDEO_MENU_LABELS)
  })

  it('lists every image tool', () => {
    render(<ToolsMenu isVideo={false} availability={ALL_ENABLED_TOOLS} onSelect={vi.fn()} />)

    const labels = screen.getAllByRole('menuitem').map((item) => {
      return item.textContent
    })

    expect(labels).toEqual(IMAGE_MENU_LABELS)
  })

  it('reports the chosen tool', () => {
    const onSelect = vi.fn()

    render(<ToolsMenu isVideo={false} availability={ALL_ENABLED_TOOLS} onSelect={onSelect} />)

    fireEvent.click(screen.getByRole('menuitem', { name: 'Mask' }))

    expect(onSelect).toHaveBeenCalledWith('mask')
  })

  it('disables a tool the version cannot run', () => {
    const availability = {
      ...ALL_ENABLED_TOOLS,
      restore: { enabled: false, reason: 'Restore is not available' },
    }

    render(<ToolsMenu isVideo={false} availability={availability} onSelect={vi.fn()} />)

    const restore = screen.getByRole('menuitem', { name: 'Restore' })

    expect(restore).toHaveProperty('disabled', true)
  })
})

describe('menuEntries', () => {
  it('keeps one Tools submenu and no Edit submenu', () => {
    const entries = menuEntries({
      isVideo: false,
      isImage: true,
      isCompleted: true,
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

    expect(tools.entries).toHaveLength(IMAGE_MENU_LABELS.length)

    expect(
      tools.entries.map((entry) => {
        return entry.label
      }),
    ).toEqual(IMAGE_MENU_LABELS)
  })
})

describe('video menuEntries', () => {
  it('keeps only the tools a completed video supports', () => {
    const entries = menuEntries({
      isVideo: true,
      isImage: false,
      isCompleted: true,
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
        depth_map: { enabled: true, reason: null },
        grade: { enabled: true, reason: null },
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
    ).toEqual(VIDEO_MENU_LABELS)

    expect(
      tools.entries.some((entry) => {
        return entry.key === 'clean_up'
      }),
    ).toBe(false)
  })
})

describe('reference action', () => {
  it('is absent from the video and image menus', () => {
    // The card Reference button covers reference actions, so neither menu repeats them.
    const video = menuEntries({
      isVideo: true,
      isImage: false,
      isCompleted: true,
      versionCount: 1,
      revealLabel: 'Reveal',
      actions: actions(),
      stop: null,
    })

    const image = menuEntries({
      isVideo: false,
      isImage: true,
      isCompleted: true,
      versionCount: 1,
      revealLabel: 'Reveal',
      actions: actions(),
      stop: null,
    })

    expect(
      video.some((entry) => {
        return entry.key === 'add-reference'
      }),
    ).toBe(false)

    expect(
      image.some((entry) => {
        return entry.key === 'add-reference'
      }),
    ).toBe(false)
  })
})
