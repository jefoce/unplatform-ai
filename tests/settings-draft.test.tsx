// @vitest-environment jsdom
import { act, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import type { EngineDeviceSetting } from '@/core/settings/engine-device'
import { selectGlassLevel, useGlassStore } from '@/lib/glass-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'
import { useUpdateStore } from '@/lib/update-store'

import { getDraftMocks, renderDraft } from './helpers/settings-draft-harness'

const mocks = getDraftMocks()

describe('settings draft baseline', () => {
  it('loads the saved engine device, glass level and auto check', async () => {
    mocks.fetchEngineDevice.mockResolvedValue({ device: 'coreml' })
    useGlassStore.setState({ level: 'light', previewLevel: null, isFallback: false })

    const { result } = renderDraft()

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })

    expect(useGlassStore.getState().level).toBe('light')
    expect(useUpdateStore.getState().appInfo?.autoCheck).toBe(true)
    expect(result.current.canSave).toBe(false)
  })

  it('uses the default device while the saved device loads, then applies the saved one', async () => {
    const pending = Promise.withResolvers<EngineDeviceSetting>()

    mocks.fetchEngineDevice.mockReturnValue(pending.promise)

    const { result } = renderDraft()

    expect(result.current.engine.value).toEqual({ device: 'auto' })
    expect(result.current.canSave).toBe(false)

    await act(async () => {
      pending.resolve({ device: 'coreml' })
      await pending.promise
    })

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })
  })
})

describe('settings draft dirty state', () => {
  it('marks the engine device dirty without saving it immediately', async () => {
    mocks.fetchEngineDevice.mockResolvedValue({ device: 'coreml' })
    const { result } = renderDraft()

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })

    act(() => {
      result.current.engine.onChange({ device: 'cpu' })
    })

    expect(result.current.canSave).toBe(true)
    expect(mocks.saveEngineDevice).not.toHaveBeenCalled()

    act(() => {
      result.current.engine.onChange({ device: 'coreml' })
    })

    expect(result.current.canSave).toBe(false)
  })

  it('marks a glass preview dirty without persisting it', () => {
    const { result } = renderDraft()

    act(() => {
      useGlassStore.getState().setPreviewLevel('light')
    })

    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')
    expect(useGlassStore.getState().level).toBe('full')

    expect(storedGlassState().state).toEqual({ level: 'full' })
    expect(result.current.canSave).toBe(true)

    act(() => {
      useGlassStore.getState().setPreviewLevel(null)
    })

    expect(result.current.canSave).toBe(false)
  })

  it('marks automatic update checks dirty without saving them immediately', () => {
    const { result } = renderDraft()

    act(() => {
      useUpdateStore.getState().setAutoCheckDraft(false)
    })

    expect(result.current.canSave).toBe(true)
    expect(useUpdateStore.getState().appInfo?.autoCheck).toBe(true)
    expect(mocks.setAutoCheck).not.toHaveBeenCalled()

    act(() => {
      useUpdateStore.getState().setAutoCheckDraft(true)
    })

    expect(result.current.canSave).toBe(false)
  })
})

function storedGlassState(): { state?: { level?: string } } {
  return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.glassLevel) ?? '{}')
}

describe('settings draft save', () => {
  it('commits engine device, glass level and auto check together once', async () => {
    mocks.fetchEngineDevice.mockResolvedValue({ device: 'coreml' })
    const { result } = renderDraft()

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })

    act(() => {
      result.current.engine.onChange({ device: 'cpu' })
      useGlassStore.getState().setPreviewLevel('light')
      useUpdateStore.getState().setAutoCheckDraft(false)
    })

    await act(async () => {
      await result.current.onSave()
    })

    expect(mocks.saveEngineDevice).toHaveBeenCalledTimes(1)
    expect(mocks.saveEngineDevice).toHaveBeenCalledWith({ device: 'cpu' })
    expect(mocks.setAutoCheck).toHaveBeenCalledTimes(1)
    expect(mocks.setAutoCheck).toHaveBeenCalledWith(false)
    expect(useUpdateStore.getState().appInfo?.autoCheck).toBe(false)
    expect(useUpdateStore.getState().autoCheckDraft).toBeNull()
    expect(useGlassStore.getState().level).toBe('light')
    expect(useGlassStore.getState().previewLevel).toBeNull()
    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')

    expect(storedGlassState().state).toEqual({ level: 'light' })
    expect(mocks.saveSecrets).not.toHaveBeenCalled()
    expect(result.current.canSave).toBe(false)
    expect(result.current.engine.value).toEqual({ device: 'cpu' })
  })
})

describe('settings draft discard', () => {
  it('discards every draft change and reverts the glass preview', async () => {
    mocks.fetchEngineDevice.mockResolvedValue({ device: 'coreml' })
    mocks.confirmAction.mockResolvedValue(true)
    const { result, closeSettings } = renderDraft()

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })

    act(() => {
      result.current.engine.onChange({ device: 'cpu' })
      useGlassStore.getState().setPreviewLevel('light')
      useUpdateStore.getState().setAutoCheckDraft(false)
    })

    await act(async () => {
      await result.current.onClose(false)
    })

    expect(mocks.confirmAction).toHaveBeenCalledWith({
      title: 'Discard changes?',
      message: 'Your unsaved changes will be lost.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    })

    expect(useGlassStore.getState().level).toBe('full')
    expect(useGlassStore.getState().previewLevel).toBeNull()
    expect(selectGlassLevel(useGlassStore.getState())).toBe('full')
    expect(useUpdateStore.getState().autoCheckDraft).toBeNull()
    expect(useUpdateStore.getState().appInfo?.autoCheck).toBe(true)
    expect(result.current.engine.value).toEqual({ device: 'coreml' })
    expect(closeSettings).toHaveBeenCalledTimes(1)
    expect(mocks.saveEngineDevice).not.toHaveBeenCalled()
    expect(mocks.setAutoCheck).not.toHaveBeenCalled()
  })
})

describe('settings draft editing continues', () => {
  it('keeps the draft and preview when editing continues', async () => {
    mocks.fetchEngineDevice.mockResolvedValue({ device: 'coreml' })
    mocks.confirmAction.mockResolvedValue(false)
    const { result, closeSettings } = renderDraft()

    await waitFor(() => {
      expect(result.current.engine.value).toEqual({ device: 'coreml' })
    })

    act(() => {
      result.current.engine.onChange({ device: 'cpu' })
      useGlassStore.getState().setPreviewLevel('light')
      useUpdateStore.getState().setAutoCheckDraft(false)
    })

    await act(async () => {
      await result.current.onClose(false)
    })

    expect(closeSettings).not.toHaveBeenCalled()
    expect(selectGlassLevel(useGlassStore.getState())).toBe('light')
    expect(useUpdateStore.getState().autoCheckDraft).toBe(false)
    expect(result.current.engine.value).toEqual({ device: 'cpu' })
  })

  it('closes cleanly without asking when nothing changed', async () => {
    const { result, closeSettings } = renderDraft()

    await act(async () => {
      await result.current.onClose(false)
    })

    expect(mocks.confirmAction).not.toHaveBeenCalled()
    expect(closeSettings).toHaveBeenCalledTimes(1)
  })
})
