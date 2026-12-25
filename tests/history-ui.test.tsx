/* eslint-disable max-lines -- placeholder row cases share the history UI suite */

// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { SWRConfig } from 'swr'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { STATUS_HELP } from '@/core/status-help'
import { DetailsPanel } from '@/features/history/details/DetailsPanel'
import { openableViewOrder } from '@/features/history/list/can-open'
import { HistoryGrid } from '@/features/history/list/HistoryGrid'
import { HistoryRow } from '@/features/history/list/HistoryRow'
import { syncLiveProgress } from '@/features/history/list/live-progress-store'
import { useSelectionStore } from '@/features/history/selection/selection-store'
import { SelectionBar } from '@/features/history/selection/SelectionBar'
import { type StatusView, videoStatusView } from '@/features/history/status/status-view'
import { StatusOverlay } from '@/features/history/status/StatusOverlay'
import { toolPlaceholderItems } from '@/features/tools/tool-placeholder'
import { runEntries, runMeta } from '@/features/tools/tool-run'

import type { ToolCreateBody } from '../src/core/api/tools'
import { ZOOM_DEFAULT } from '../src/core/constants'
import type { ToolItemView } from '../src/core/feed/grid-item'
import type { ToolItemMeta } from '../src/core/schemas/tool-item-meta'
import type { ToolRecord } from '../src/core/schemas/tool-record'
import { getEditStack } from '../src/lib/api/edits'
import { isVideoItem } from '../src/lib/feed/history-item'
import { videoItem } from '../src/lib/feed/video-item'
import {
  handleNoop,
  ids,
  item,
  items,
  Observer,
  record,
  setOrder,
  setSelection,
  tile,
} from './helpers/history'
import { imageItem, REFERENCE_ID, referenceSnapshot } from './helpers/image-details-fixture'
import { LEGACY_TOOL_META } from './helpers/legacy-tool-record'
import { required } from './helpers/required'
import { storedRecord } from './helpers/stored-record'
import { STACK, THIRD_ID } from './helpers/version-list-fixtures'

const apiPost = vi.hoisted(() => {
  return vi.fn()
})

const apiDelete = vi.hoisted(() => {
  return vi.fn()
})

const confirm = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/lib/api/tools', async () => {
  const actual = await vi.importActual('@/lib/api/tools')

  return { ...actual, listTools: vi.fn().mockResolvedValue([]) }
})

vi.mock('../src/lib/api/edits')

vi.mock('@/lib/fetcher', () => {
  return {
    apiPost,
    apiDelete,
    apiPatch: vi.fn(),
    fetcher: vi.fn(),
    ApiError: class ApiError extends Error {
      status = 0
    },
  }
})

vi.mock('@/lib/platform', () => {
  return {
    platform: { confirm, saveVideo: vi.fn(), saveVideos: vi.fn() },
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: confirm }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn() } }
})

const RAW_ERROR = 'Provider said no.'
const PLACEHOLDER_RUN = 'placeholder-run'

function videoPlaceholderBody(): ToolCreateBody {
  return {
    role: 'upscale_video',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 4, modelId: 'realesrgan' },
    origin: { kind: 'tool', tool: 'upscale', options: {} },
    destination: 'new-item',
  }
}

function videoPlaceholderRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: PLACEHOLDER_RUN,
    createdAt: now,
    updatedAt: now,
    role: 'upscale_video',
    engine: 'builtin',
    source: { uploadId: 'upload-one' },
    fromVersionId: null,
    inputs: { scale: 4 },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function renderPlaceholder(): HTMLElement {
  const item = toolPlaceholderItems({
    recordKind: 'video',
    loadedRecordIds: new Set(),
  }).find(isVideoItem)

  if (item === undefined) {
    throw new Error('missing placeholder')
  }

  return render(<HistoryRow item={item} onMeasuredHeight={handleNoop} />).container
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.stubGlobal('ResizeObserver', Observer)
  useSelectionStore.getState().clear()
  runEntries.clear()
  runMeta.clear()
  apiPost.mockReset()
  apiDelete.mockReset()
  confirm.mockReset()
  confirm.mockResolvedValue(true)
})

afterEach(() => {
  cleanup()
  useSelectionStore.getState().clear()
  runEntries.clear()
  runMeta.clear()
  vi.unstubAllGlobals()
})

describe('selectable cards', () => {
  it('renders a checkbox for terminal records only', () => {
    const records = [
      record('done'),
      record('bad', { status: 'failed', error: RAW_ERROR }),
      record('cancelled', { status: 'cancelled' }),
      record('expired', { status: 'expired' }),
      record('active', { status: 'in_progress' }),
    ]

    setOrder(['done', 'bad', 'cancelled', 'expired'])

    const { container } = render(
      <HistoryGrid items={items(records)} zoom={ZOOM_DEFAULT} onOpen={handleNoop} />,
    )

    expect(screen.getAllByRole('checkbox')).toHaveLength(4)
    expect(container.querySelector('#history-item-active [role="checkbox"]')).toBeNull()
  })

  it('ignores a click on an active card while selecting', () => {
    const records = [record('a'), record('b', { status: 'in_progress' })]

    setOrder(['a'])

    const { container } = render(
      <HistoryGrid items={items(records)} zoom={ZOOM_DEFAULT} onOpen={handleNoop} />,
    )

    act(() => {
      return fireEvent.click(screen.getByRole('checkbox'))
    })

    expect(ids()).toEqual(['a'])

    fireEvent.click(tile(container, 'b'))
    expect(ids()).toEqual(['a'])
  })

  it('skips active cards in a shift range', () => {
    const records = [record('a'), record('b', { status: 'in_progress' }), record('c')]

    setOrder(['a', 'c'])

    const { container } = render(
      <HistoryGrid items={items(records)} zoom={ZOOM_DEFAULT} onOpen={handleNoop} />,
    )

    act(() => {
      return fireEvent.click(
        required(
          container.querySelector<HTMLElement>('#history-item-a [role="checkbox"]'),
          'a box',
        ),
      )
    })

    fireEvent.click(
      required(container.querySelector<HTMLElement>('#history-item-c [role="checkbox"]'), 'c box'),
      { shiftKey: true },
    )

    expect(ids()).toEqual(['a', 'c'])
  })
})

const REAL_PERSON_IMAGE = 'InputImageSensitiveContentDetected.PrivacyInformation: blocked'
const REAL_PERSON_VIDEO = 'InputVideoSensitiveContentDetected.PrivacyInformation: blocked'

describe('failed pill corner', () => {
  it('uses the same checkbox corner as completed cards and keeps the pill apart', () => {
    setOrder(['f'])

    const { container } = render(
      <HistoryGrid
        items={[item('f', { status: 'failed', error: RAW_ERROR })]}
        zoom={ZOOM_DEFAULT}
        onOpen={handleNoop}
      />,
    )

    const wrapper = required(screen.getByRole('checkbox').parentElement, 'checkbox wrapper')

    expect(wrapper.className).toContain('z-40')
    expect(wrapper.className).toContain('left-3')
    expect(wrapper.className).toContain('top-3')

    const pillWrapper = required(
      container.querySelector<HTMLElement>('#history-item-f .absolute.z-30.left-4'),
      'failed pill',
    )

    expect(pillWrapper.className).toContain('left-4')
    expect(pillWrapper.className).toContain('top-4')
    expect(within(pillWrapper).getByText('Failed')).not.toBeNull()
    expect(within(pillWrapper).queryByRole('checkbox')).toBeNull()
  })

  it('shows the new hints and no Reuse with button for real-person errors', () => {
    render(
      <HistoryGrid
        items={[
          item('img', { status: 'failed', error: REAL_PERSON_IMAGE }),
          item('vid', { status: 'failed', error: REAL_PERSON_VIDEO }),
        ]}
        zoom={ZOOM_DEFAULT}
        onOpen={handleNoop}
      />,
    )

    expect(screen.getByText('Use a different image, or choose another model.')).not.toBeNull()
    expect(screen.getByText('Use a different video, or choose another model.')).not.toBeNull()
    expect(screen.queryByText(/Reuse with/)).toBeNull()
  })

  it('keeps the pill and hides the checkbox on an active card', () => {
    render(
      <HistoryGrid
        items={[item('g', { status: 'in_progress' })]}
        zoom={ZOOM_DEFAULT}
        onOpen={handleNoop}
      />,
    )

    expect(screen.getByText('Generating')).not.toBeNull()
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})

describe('failed details panel', () => {
  it('shows Reuse and Details without the red error box', () => {
    render(<DetailsPanel item={item('f', { status: 'failed', error: RAW_ERROR })} />)

    expect(screen.getByRole('button', { name: 'Reuse' })).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Details' })).not.toBeNull()
    expect(screen.queryByText(RAW_ERROR)).toBeNull()
    expect(screen.queryByText('Generation failed')).toBeNull()
  })

  it('opens the raw monospace text plus Copy from Details', async () => {
    render(<DetailsPanel item={item('f', { status: 'failed', error: RAW_ERROR })} />)

    fireEvent.click(screen.getByRole('button', { name: 'Details' }))

    const raw = await screen.findByText(RAW_ERROR)

    expect(raw.tagName).toBe('PRE')
    expect(raw.className).toContain('font-mono')
    expect(raw.className).toContain('text-xs')
    expect(screen.getByRole('button', { name: 'Copy' })).not.toBeNull()
  })

  it('shows the Gemini storage-off title and keeps the raw text under Details', async () => {
    const raw =
      'Storage is off for this project. Visit www.aistudio.google.com/logs to update storage settings or contact your project admin'

    const hint =
      "If you use your own Google key in OpenRouter, turn storage on at aistudio.google.com/logs. Otherwise this is on the provider's side: try again later or pick another model."

    const base = record('gemini-off', { status: 'failed', error: raw, output: undefined })

    const gemini = {
      ...base,
      input: { ...base.input, presetId: 'gemini-omni-1.2-flash' },
      preset: { id: 'gemini-omni-1.2-flash', title: 'Gemini Omni 1.2 Flash', slug: 'gemini' },
    }

    const { unmount } = render(<StatusOverlay view={videoStatusView(gemini)} />)

    expect(screen.getByText('Google rejected the request (project storage is off)')).not.toBeNull()
    expect(screen.getByText(hint)).not.toBeNull()
    unmount()

    render(<DetailsPanel item={videoItem(gemini)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Details' }))

    const rawNode = await screen.findByText(raw)

    expect(rawNode.tagName).toBe('PRE')
  })
})

describe('details panel', () => {
  it('shows cost and the generation time for the row and the modal', () => {
    const job = {
      id: 'job-v',
      submittedAt: '2026-01-01T00:00:00.000Z',
      completedAt: '2026-01-01T00:01:15.000Z',
    }

    render(<DetailsPanel item={item('v', { job })} />)

    expect(screen.getByText('Seedance')).not.toBeNull()
    expect(screen.getByText('Not billed')).not.toBeNull()
    // Submit to completion of the job, not the 4 s clip length.
    expect(screen.getByText('1:15')).not.toBeNull()
  })
})

describe('mixed selection bar', () => {
  it('downloads the finished items, has no like, keeps delete working for both', async () => {
    const records = [record('a'), record('b', { status: 'failed', error: RAW_ERROR })]

    setOrder(['a', 'b'])
    setSelection(['a', 'b'])
    apiPost.mockResolvedValue({ done: ['a', 'b'], skipped: [] })
    render(<SelectionBar items={items(records)} isFeedActive />)

    const download = screen.getByRole('button', { name: 'Download' })
    const remove = screen.getByRole('button', { name: 'Delete selected videos' })

    expect(screen.queryByRole('button', { name: /Like selected/ })).toBeNull()
    expect((download as HTMLButtonElement).disabled).toBe(false)
    expect(download.getAttribute('title')).toBeNull()
    expect((remove as HTMLButtonElement).disabled).toBe(false)

    fireEvent.click(remove)

    await waitFor(() => {
      expect(apiPost).toHaveBeenCalledWith('/api/generations/batch', {
        action: 'delete',
        ids: ['a', 'b'],
      })
    })

    expect(ids()).toEqual([])
  })
})

describe('upload placeholder row', () => {
  beforeEach(() => {
    runMeta.set(PLACEHOLDER_RUN, {
      recordId: '',
      itemId: '',
      kind: 'upscale',
      label: 'Upscale',
      body: videoPlaceholderBody(),
    })
  })

  it('shows the placeholder media without detail actions', () => {
    runEntries.set(PLACEHOLDER_RUN, {
      record: videoPlaceholderRecord('queued'),
      error: null,
      isDone: false,
    })

    const container = renderPlaceholder()

    expect(container.querySelectorAll('[data-tool-placeholder]')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(screen.queryByText('Reuse')).toBeNull()
  })

  it('shows the failed card when the run fails', () => {
    runEntries.set(PLACEHOLDER_RUN, {
      record: null,
      error: new Error('The tool run failed'),
      isDone: true,
    })

    const container = renderPlaceholder()

    expect(container.querySelectorAll('[data-tool-placeholder]')).toHaveLength(1)
    expect(screen.getByText('The tool run failed')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull()
  })

  it('renders a running tool item through the generation details panel', () => {
    runEntries.set(PLACEHOLDER_RUN, {
      record: videoPlaceholderRecord('running'),
      error: null,
      isDone: false,
    })

    const container = renderPlaceholder()
    const panel = container.querySelector<HTMLElement>('[data-details-panel]')

    expect(panel).not.toBeNull()
    expect(panel?.querySelector('[data-tool-details]')).not.toBeNull()
    expect(panel?.querySelectorAll('[data-tool-setting]').length).toBeGreaterThan(0)
    expect(screen.queryByText('Prompt')).toBeNull()
    expect(screen.getByText('Free')).not.toBeNull()
  })
})

describe('view order', () => {
  it('skips a tool placeholder on previous and next', () => {
    const order = openableViewOrder([
      item('a'),
      { ...item('run-one'), toolRunId: 'run-one' },
      item('c'),
    ])

    expect(order).toEqual(['a', 'c'])
  })
})

describe('live progress', () => {
  it('falls back to the record percent and advances on a poll', () => {
    const view: StatusView = {
      label: 'Generating',
      tone: 'accent',
      help: STATUS_HELP.generating,
      error: null,
      progressPercent: 8,
      progressPhase: 'running',
    }

    render(<StatusOverlay view={view} recordId="live-run" />)

    expect(screen.getByRole('img', { name: 'Generating 8%' })).not.toBeNull()

    act(() => {
      syncLiveProgress([
        storedRecord('live-run', {
          status: 'in_progress',
          progress: { percent: 64, queuePosition: null, waitingOn: null },
        }),
      ])
    })

    expect(screen.getByRole('img', { name: 'Generating 64%' })).not.toBeNull()

    const bar = document.querySelector<HTMLElement>('[data-status-progress] > div')

    expect(bar?.style.width).toBe('64%')
  })
})

describe('finished tool card', () => {
  it('shows the Quality model and its first badge from the inputs', () => {
    const tool: ToolItemMeta = {
      role: 'upscale',
      engine: 'builtin',
      label: 'Upscale 2x',
      modelId: 'upscale-quality',
      endpointId: null,
      inputs: { scale: 2, modelId: 'upscale-quality' },
      sourceTitle: null,
      sourceUploadId: null,
      fps: null,
    }

    const toolRecord = { ...record('tool-card'), tool }

    render(<DetailsPanel item={videoItem(toolRecord)} />)

    expect(screen.getByText('Local · Quality')).not.toBeNull()

    const firstChip = document.querySelector('[data-tool-setting]')

    expect(firstChip?.textContent).toBe('Quality')
    expect(document.querySelector('[data-details-settings]')).toBeNull()
  })

  it('renders a legacy custom record without the ComfyUI prefix', () => {
    const toolRecord = { ...record('legacy-tool-card'), tool: LEGACY_TOOL_META }

    render(<DetailsPanel item={videoItem(toolRecord)} />)

    const line = document.querySelector('[data-tool-details] p')

    expect(line?.textContent).toBe('seedvr2-3b')
    expect(screen.getByText('Endpoint: endpoint-one')).not.toBeNull()
    expect(screen.queryByText(/ComfyUI · /u)).toBeNull()
  })

  it('shows one source thumb and only tool badges for a tool output', () => {
    const tool: ToolItemView = {
      label: 'Upscale 2x',
      engine: 'builtin',
      engineLine: 'Local · Quality',
      endpointId: null,
      sourceThumbSrc: '/thumbs/source',
      sourceLabel: 'from cat.png',
      settings: [{ key: 'model', label: 'Quality' }],
      createdAt: '2026-01-01T00:00:00.000Z',
    }

    const item = {
      ...imageItem({ references: [REFERENCE_ID], inputsSnapshot: referenceSnapshot() }),
      tool,
    }

    render(<DetailsPanel item={item} />)

    expect(document.querySelectorAll('[data-tool-source-row]')).toHaveLength(1)
    expect(document.querySelectorAll('[data-input-thumbs]')).toHaveLength(0)
    expect(document.querySelector('[data-image-settings]')).toBeNull()
  })
})

describe('tool record details', () => {
  it('keeps the version strip and actions for a tool-created record', async () => {
    vi.mocked(getEditStack).mockResolvedValue(STACK)

    const tool: ToolItemMeta = {
      role: 'upscale',
      engine: 'builtin',
      label: 'Upscale 4x',
      modelId: 'realesr-x4v3',
      endpointId: null,
      inputs: { scale: 4, modelId: 'realesr-x4v3' },
      sourceTitle: null,
      sourceUploadId: null,
      fps: null,
    }

    const toolRecord = {
      ...record('record-1'),
      edits: { count: 5, coverId: THIRD_ID },
      tool,
    }

    render(
      <SWRConfig
        value={{
          provider: () => {
            return new Map()
          },
        }}
      >
        <DetailsPanel item={videoItem(toolRecord)} />
      </SWRConfig>,
    )

    await screen.findByText('V1 · Original')

    expect(document.querySelectorAll('[data-edit-version]').length).toBe(5)
    expect(screen.getByRole('button', { name: 'Set V1 · Original as cover' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Delete V2 · Upscale 4x' })).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Delete V1 · Original' })).toBeNull()
  })
})
