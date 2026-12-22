// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useGeneratorStore } from '@/features/generator/store/store'
import { ingestDroppedPaths, routeFiles } from '@/features/media-input/route-files'
import { linkDroppedPaths } from '@/features/shared/link-dropped'
import { uploadFiles } from '@/lib/api/uploads'

import { upload } from './helpers/validation-fixtures'

const toast = vi.hoisted(() => {
  return { skipped: vi.fn(), error: vi.fn(), limitText: 'This model takes up to 9 references.' }
})

vi.mock('sonner', () => {
  return { toast: Object.assign(toast.skipped, { error: toast.error }) }
})

vi.mock('@/lib/api/uploads', () => {
  return { uploadFiles: vi.fn() }
})

vi.mock('@/features/shared/link-dropped', () => {
  return {
    linkDroppedPaths: vi.fn(async () => {
      return []
    }),
  }
})

const png = new File(['png'], 'a.png', { type: 'image/png' })

beforeEach(() => {
  vi.clearAllMocks()

  useGeneratorStore.setState({
    presetId: 'seedance-2.0',
    tab: 'references',
    references: [],
    frames: { start: null, end: null },
    uploadsById: {},
  })
})

afterEach(() => {
  document.body.replaceChildren()
})

interface DialogAttributes {
  hidden?: boolean
  state?: string
  style?: string
}

function addDialog(attributes: DialogAttributes = {}): HTMLElement {
  const dialog = document.createElement('div')

  dialog.setAttribute('role', 'dialog')

  if (attributes.hidden === true) {
    dialog.hidden = true
  }

  if (attributes.state !== undefined) {
    dialog.setAttribute('data-state', attributes.state)
  }

  if (attributes.style !== undefined) {
    dialog.setAttribute('style', attributes.style)
  }

  document.body.append(dialog)

  return dialog
}

describe('drops with a dialog open', () => {
  it('toasts when a visible dialog blocks a file drop', async () => {
    addDialog()

    await routeFiles([png])

    expect(uploadFiles).not.toHaveBeenCalled()
    expect(toast.skipped).toHaveBeenCalledWith('Close the open window first')
  })

  it('toasts when a visible dialog blocks a dropped path', async () => {
    addDialog()

    await ingestDroppedPaths(['/tmp/photo.png'])

    expect(linkDroppedPaths).not.toHaveBeenCalled()
    expect(toast.skipped).toHaveBeenCalledWith('Close the open window first')
  })

  it('ignores a closed dialog', async () => {
    const frame = upload('frame-1', 'image')

    addDialog({ state: 'closed' })
    vi.mocked(uploadFiles).mockResolvedValue([frame])

    await routeFiles([png])

    expect(uploadFiles).toHaveBeenCalledWith([png])
    expect(toast.skipped).not.toHaveBeenCalled()
  })

  it('ignores a hidden dialog', async () => {
    const frame = upload('frame-1', 'image')

    addDialog({ hidden: true })
    vi.mocked(uploadFiles).mockResolvedValue([frame])

    await routeFiles([png])

    expect(uploadFiles).toHaveBeenCalledWith([png])
    expect(toast.skipped).not.toHaveBeenCalled()
  })

  it('ignores a dialog that is not displayed', async () => {
    const frame = upload('frame-1', 'image')

    addDialog({ style: 'display: none' })
    vi.mocked(uploadFiles).mockResolvedValue([frame])

    await routeFiles([png])

    expect(uploadFiles).toHaveBeenCalledWith([png])
    expect(toast.skipped).not.toHaveBeenCalled()
  })

  it('links a dropped path while only a closed dialog exists', async () => {
    addDialog({ state: 'closed' })
    vi.mocked(linkDroppedPaths).mockResolvedValue([])

    await ingestDroppedPaths(['/tmp/photo.png'])

    expect(linkDroppedPaths).toHaveBeenCalledTimes(1)
    expect(toast.skipped).not.toHaveBeenCalled()
  })
})
