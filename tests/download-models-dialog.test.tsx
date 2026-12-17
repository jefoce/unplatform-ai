// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { ModelInstallView } from '@/core/models/model-types'
import { DownloadModelsDialog } from '@/features/tools/download-models-dialog'

function modelOf(overrides: Partial<ModelInstallView>): ModelInstallView {
  return {
    id: 'model-1',
    toolRole: 'upscale',
    title: 'Model one',
    tier: 'fast',
    floor: 0,
    license: { id: 'mit', url: 'https://example.com/license' },
    licenseNotice: null,
    state: 'downloading',
    bytesOnDisk: 50,
    totalBytes: 100,
    error: null,
    errorKind: null,
    ...overrides,
  }
}

interface RenderDialogParams {
  models: ModelInstallView[]
  isDownloading: boolean
}

function renderDialog(params: RenderDialogParams) {
  const onCancel = vi.fn()
  const onRetryModel = vi.fn()
  const onOpenChange = vi.fn()
  const onConfirm = vi.fn()

  render(
    <DownloadModelsDialog
      title="Download models?"
      models={params.models}
      isOpen
      isDownloading={params.isDownloading}
      onOpenChange={onOpenChange}
      onConfirm={onConfirm}
      onCancel={onCancel}
      onRetryModel={onRetryModel}
    />,
  )

  return { onCancel, onRetryModel, onOpenChange, onConfirm }
}

afterEach(() => {
  cleanup()
})

describe('download models dialog', () => {
  it('shows a progress row per model with percent and a cancel download action', () => {
    const failed = modelOf({
      id: 'model-2',
      title: 'Model two',
      state: 'failed',
      bytesOnDisk: 10,
      errorKind: 'network',
      error: 'network error',
    })

    const actions = renderDialog({
      models: [modelOf({}), failed],
      isDownloading: true,
    })

    expect(screen.getByText('50%')).toBeTruthy()

    const chip = screen.getByRole('button', { name: '1 errors' })

    expect(chip.textContent).toBe('1')

    expect(
      screen.queryByText('Could not reach Hugging Face. Check your connection and try again.'),
    ).toBeNull()

    fireEvent.click(chip)

    expect(
      screen.getByText('Could not reach Hugging Face. Check your connection and try again.'),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(actions.onRetryModel).toHaveBeenCalledWith('model-2')

    fireEvent.click(screen.getByRole('button', { name: 'Cancel download' }))

    expect(actions.onCancel).toHaveBeenCalledTimes(1)
  })

  it('blocks escape while downloading and confirms before the start', () => {
    const downloading = renderDialog({
      models: [modelOf({})],
      isDownloading: true,
    })

    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' })

    expect(downloading.onOpenChange).not.toHaveBeenCalled()

    cleanup()

    const idle = renderDialog({
      models: [modelOf({ state: 'absent', bytesOnDisk: 0 })],
      isDownloading: false,
    })

    fireEvent.click(screen.getByRole('button', { name: 'Download and run' }))

    expect(idle.onConfirm).toHaveBeenCalledTimes(1)
  })

  it('shows the non-commercial notice for the GFPGAN pack only', () => {
    const text =
      'Faces uses weights under non-commercial terms (NVIDIA StyleGAN2). By downloading you accept them.'

    renderDialog({
      models: [
        modelOf({
          id: 'gfpgan-1-4',
          title: 'Faces',
          state: 'absent',
          bytesOnDisk: 0,
          licenseNotice: {
            text,
            links: ['https://github.com/TencentARC/GFPGAN/blob/master/LICENSE'],
          },
        }),
        modelOf({ id: 'nafnet-sidd', title: 'Denoise', state: 'absent', bytesOnDisk: 0 }),
      ],
      isDownloading: false,
    })

    const notices = document.querySelectorAll('[data-model-license-notice]')

    expect(notices).toHaveLength(1)
    expect(notices[0]?.textContent).toContain(text)
    expect(screen.getByRole('button', { name: 'Full terms' })).toBeTruthy()
  })
})
