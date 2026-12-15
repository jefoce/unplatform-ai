// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import { defaultToolInputs } from '@/features/generator/generate/tool-bar-body'
import { startToolBarRun } from '@/features/generator/generate/tool-bar-run'
import { rememberToolEngine } from '@/features/image-generator/tool-engines'
import { useToolModeStore } from '@/features/image-generator/tool-mode-store'
import { useToolBar } from '@/features/image-generator/use-tool-bar'

vi.mock('@/features/generator/generate/tool-bar-run', () => {
  return { startToolBarRun: vi.fn() }
})

vi.mock('sonner', () => {
  const toast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
  })

  return { toast }
})

const runRecord = { id: 'run-1' } as ToolRecord

vi.mocked(startToolBarRun).mockResolvedValue({ isDuplicate: true, record: runRecord })

describe('tool bar duplicate run', () => {
  beforeEach(() => {
    useToolModeStore.setState({
      toolKind: 'upscale',
      input: {
        source: { uploadId: 'upload-1' },
        title: 'Saved image',
        mediaKind: 'image',
        recordId: null,
        versionId: null,
      },
      inputs: defaultToolInputs('upscale'),
      source: null,
    })
  })

  afterEach(() => {
    cleanup()
    vi.mocked(toast).mockClear()
    vi.mocked(startToolBarRun).mockClear()
    localStorage.clear()
    useToolModeStore.getState().exit()
  })

  it('toasts the literal Already queued for a duplicate run', async () => {
    const { result } = renderHook(() => {
      return useToolBar()
    })

    act(() => {
      result.current.run()
    })

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith('Already queued')
    })
  })

  it('uses the builtin engine when no source is selected despite a remembered custom engine', async () => {
    rememberToolEngine('upscale', 'custom')

    const { result } = renderHook(() => {
      return useToolBar()
    })

    act(() => {
      result.current.run()
    })

    await waitFor(() => {
      expect(startToolBarRun).toHaveBeenCalled()
    })

    expect(vi.mocked(startToolBarRun).mock.calls.at(-1)?.[0].engine).toBe('builtin')
  })
})
