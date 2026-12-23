// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useBlurBarGate } from '@/features/generator/generate/use-blur-bar-gate'

import { modelDownloadStub } from './helpers/model-download-stub'

afterEach(() => {
  cleanup()
})

describe('blur bar model gate', () => {
  it('checks the depth model before showing the preview', () => {
    const check = vi.fn()
    const show = vi.fn()

    const { result } = renderHook(() => {
      return useBlurBarGate({
        download: { ...modelDownloadStub(), check },
        show,
        hideNow: vi.fn(),
      })
    })

    act(() => {
      result.current.handleOptionsOpenChange(true)
    })

    expect(check).toHaveBeenCalledTimes(1)
    expect(check.mock.calls[0]?.[0].modelIds).toEqual(['depth-anything-3-small'])
    expect(show).not.toHaveBeenCalled()

    act(() => {
      check.mock.calls[0]?.[0].onReady()
    })

    expect(show).toHaveBeenCalledTimes(1)
    expect(result.current.attempt).toBe(1)
  })

  it('opens the download dialog for a model_missing preview and retries after install', () => {
    const openFor = vi.fn()
    const show = vi.fn()

    const { result } = renderHook(() => {
      return useBlurBarGate({
        download: { ...modelDownloadStub(), openFor },
        show,
        hideNow: vi.fn(),
      })
    })

    act(() => {
      result.current.handleOptionsOpenChange(true)
    })

    act(() => {
      result.current.handleMissingModels(['depth-anything-3-small'])
    })

    expect(openFor).toHaveBeenCalledTimes(1)
    expect(openFor.mock.calls[0]?.[0]).toEqual(['depth-anything-3-small'])
    expect(show).not.toHaveBeenCalled()

    act(() => {
      openFor.mock.calls[0]?.[1]()
    })

    expect(show).toHaveBeenCalledTimes(1)
    expect(result.current.attempt).toBe(1)
  })

  it('does not reopen the dialog for the same missing list', () => {
    const openFor = vi.fn()

    const { result } = renderHook(() => {
      return useBlurBarGate({
        download: { ...modelDownloadStub(), openFor },
        show: vi.fn(),
        hideNow: vi.fn(),
      })
    })

    act(() => {
      result.current.handleOptionsOpenChange(true)
      result.current.handleMissingModels(['depth-anything-3-small'])
      result.current.handleMissingModels(['depth-anything-3-small'])
    })

    expect(openFor).toHaveBeenCalledTimes(1)
  })
})
