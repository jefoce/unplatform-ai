// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getPreset } from '@/core/presets'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { editTerms } from '@/core/video-edit/edit-input'
import { editRetryOf } from '@/core/video-edit/retry-decision'
import { knownInputEntries } from '@/features/history/actions/menu-video'
import { videoRegenerateDescription } from '@/features/history/actions/regenerate-confirm'
import { useEditVersionRecord } from '@/features/history/details/use-edit-version-record'

import { storedRecord } from './helpers/stored-record'
import { SwrTestProvider } from './helpers/swr-test'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function termsOf(presetId: string, clipSec: number) {
  const { edit } = getPreset(presetId)

  if (edit === undefined) {
    throw new Error(`${presetId} cannot edit`)
  }

  return editTerms(edit, clipSec)
}

describe('lengths of an edit', () => {
  it('bills the length it asks for', () => {
    expect(termsOf('gemini-omni-1.2-flash', 3.6)).toEqual({
      requestedSec: 4,
      billedOutputSec: 4,
      billedInputSec: 0,
    })

    expect(termsOf('gemini-omni-1.2-flash', 3.4).billedOutputSec).toBe(3)
  })

  it('follows the clip for a model that takes no length', () => {
    expect(termsOf('flux-video-edit', 3.6)).toMatchObject({
      billedOutputSec: 3.6,
      billedInputSec: 0,
    })

    expect(termsOf('muse-video-2', 4.5)).toMatchObject({
      billedOutputSec: 4.5,
      billedInputSec: 4.5,
    })

    expect(termsOf('happywan', 5.01)).toMatchObject({ billedOutputSec: 6, billedInputSec: 6 })
  })
})

function editRecord(durationSec: number | undefined): GenerationRecord {
  const base = storedRecord('edit', { status: 'completed' })

  return {
    ...base,
    input: {
      ...base.input,
      presetId: 'happywan',
      tab: 'edit',
      resolution: '480p',
      editSource: 'clip',
    },
    preset: { id: 'happywan', title: 'Happy Wan', slug: 'alibaba/happywan' },
    inputsSnapshot: {
      clip: { kind: 'video', originalName: 'clip.mp4', source: 'file', durationSec },
    },
    cost: { ...base.cost, estimatedUsd: 9 },
  }
}

describe('price before Regenerate', () => {
  it('is quoted again from the clip', () => {
    expect(videoRegenerateDescription(editRecord(5.01))).toContain('0.60')
  })

  it('falls back to the last estimate when the clip length is not known', () => {
    expect(videoRegenerateDescription(editRecord(undefined))).toContain('≈ $9.00')
  })
})

describe('retry of an edit', () => {
  const attachedTo = { recordId: 'source', versionId: 'source' }

  const retryOf = (overrides: Partial<GenerationRecord>) => {
    return editRetryOf(storedRecord('run', { status: 'failed', attachedTo, ...overrides }))
  }

  it('warns only when the first run may have been charged', () => {
    const job = { id: 'job', submittedAt: '2026-01-01T00:00:00.000Z' }

    expect(retryOf({ error: 'The model refused' })).toBe('paid')
    expect(retryOf({ error: 'Interrupted while uploading inputs' })).toBe('paid')
    expect(retryOf({ error: 'Download failed: 500' })).toBe('download')
    expect(retryOf({ error: 'Job not found on OpenRouter', job })).toBe('uncertain')
    expect(retryOf({ status: 'expired', error: 'Job expired', job })).toBe('uncertain')
    expect(retryOf({ status: 'in_progress' })).toBe('blocked')
  })
})

function stubItems(items: GenerationRecord[]): void {
  vi.stubGlobal('fetch', async () => {
    return new Response(JSON.stringify({ items, nextCursor: null, activeCount: 0 }), {
      headers: { 'content-type': 'application/json' },
    })
  })
}

const entry = (key: string) => {
  return { key, label: key, icon: null, onSelect: vi.fn() }
}

const keys = (isUnknown: boolean) => {
  return knownInputEntries([entry('regenerate'), entry('reuse'), entry('delete')], isUnknown).map(
    (item) => {
      return item.key
    },
  )
}

describe('input of an edited version', () => {
  const version: EditVersion = {
    id: 'version',
    parentId: 'original',
    toolId: 'edit',
    file: 'edits/record/version.mp4',
    width: 1,
    height: 1,
    hasAlpha: false,
    generationId: 'edit',
    label: 'Edit',
    createdAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
  }

  const show = (shown: EditVersion | null) => {
    return renderHook(
      () => {
        return useEditVersionRecord(shown)
      },
      { wrapper: SwrTestProvider },
    )
  }

  it('is unknown while its run loads', async () => {
    stubItems([editRecord(5)])

    const { result } = show(version)

    expect(result.current).toEqual({ record: null, isUnknown: true })

    await waitFor(() => {
      expect(result.current).toMatchObject({ record: { id: 'edit' }, isUnknown: false })
    })
  })

  it('stays unknown when the run is gone', async () => {
    const fetched = vi.fn(async () => {
      return new Response(JSON.stringify({ items: [], nextCursor: null, activeCount: 0 }))
    })

    vi.stubGlobal('fetch', fetched)

    const { result } = show(version)

    await waitFor(() => {
      expect(fetched).toHaveBeenCalled()
    })

    expect(result.current.isUnknown).toBe(true)
  })

  it('is known for a version no edit made', () => {
    expect(show({ ...version, toolId: 'original' }).result.current.isUnknown).toBe(false)
    expect(show(null).result.current.isUnknown).toBe(false)
  })

  it('takes Reuse and Regenerate out of the menu while it is unknown', () => {
    expect(keys(true)).toEqual(['delete'])
    expect(keys(false)).toEqual(['regenerate', 'reuse', 'delete'])
  })
})
