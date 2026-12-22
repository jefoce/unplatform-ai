// @vitest-environment jsdom
import { type ReactNode, useEffect, useRef } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FrameSlots } from '@/features/generator/frames/FrameSlots'
import { ReferencesBox } from '@/features/generator/references/ReferencesBox'
import { useGeneratorStore } from '@/features/generator/store/store'
import { openReferencePicker } from '@/features/image-generator/image-picker'
import { ImageReferences } from '@/features/image-generator/ImageReferences'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { pickerAnchor, registerPickerAnchor } from '@/features/media-picker/picker/anchors'
import { MediaPicker } from '@/features/media-picker/picker/MediaPicker'
import {
  closeMediaPicker,
  openMediaPicker,
  type PickerPickMode,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'

import { required } from './helpers/required'
import { installPickerFetchStub, SwrTestProvider } from './helpers/swr-test'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return { useMediaQuery: vi.fn() }
})

vi.mock('@/lib/use-media-query', () => {
  return { useMediaQuery: mocks.useMediaQuery }
})

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const image = upload('image-1', 'image')

function renderPanel(body: ReactNode): void {
  render(
    <SwrTestProvider>
      <div>
        {body}
        <button type="button">Outside</button>
      </div>
      <MediaPicker />
    </SwrTestProvider>,
  )
}

function referencesBox(): HTMLElement {
  return required(document.querySelector<HTMLElement>('[data-references-box]'), 'references box')
}

function requestAnchor(): HTMLElement | null {
  return useMediaPickerStore.getState().request?.anchor ?? null
}

function requestId(): number | undefined {
  return useMediaPickerStore.getState().request?.id
}

async function settlePicker(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByRole('dialog')).toBeTruthy()
  })
}

beforeEach(() => {
  mocks.useMediaQuery.mockReturnValue(true)
  installPickerFetchStub()
  vi.stubGlobal('ResizeObserver', Observer)

  useGeneratorStore.setState({
    presetId: 'wan-3.0',
    references: [image.id],
    uploadsById: uploadsOf(image),
    frames: { start: null, end: null },
  })
})

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  closeMediaPicker()
  mocks.useMediaQuery.mockReset()
  vi.unstubAllGlobals()
})

describe('picker anchor region', () => {
  it('anchors the picker to the references container when the add tile opens it', () => {
    renderPanel(<ReferencesBox />)

    const box = referencesBox()

    fireEvent.click(screen.getByRole('button', { name: 'Add references' }))

    expect(requestAnchor()).toBe(box)
  })

  it('anchors the empty state to the references container', () => {
    useGeneratorStore.setState({ references: [], uploadsById: {} })
    renderPanel(<ReferencesBox />)

    const box = referencesBox()

    fireEvent.click(screen.getByRole('button', { name: /^Add references/ }))

    expect(requestAnchor()).toBe(box)
  })

  it('keeps the picker open on a pointerdown inside the references container', async () => {
    renderPanel(<ReferencesBox />)

    fireEvent.click(screen.getByRole('button', { name: 'Add references' }))
    await settlePicker()

    const id = requestId()

    fireEvent.pointerDown(referencesBox(), { button: 0 })
    fireEvent.click(referencesBox())

    expect(requestId()).toBe(id)
  })

  it('closes the picker on a pointerdown elsewhere in the panel', async () => {
    renderPanel(<ReferencesBox />)

    fireEvent.click(screen.getByRole('button', { name: 'Add references' }))
    await settlePicker()

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside' }), { button: 0 })
    fireEvent.click(screen.getByRole('button', { name: 'Outside' }))

    await waitFor(() => {
      expect(requestAnchor()).toBeNull()
    })
  })

  it('keeps the picker open on the add tile and does not reopen on a container click', async () => {
    renderPanel(<ReferencesBox />)

    const tile = screen.getByRole('button', { name: 'Add references' })

    fireEvent.click(tile)
    await settlePicker()

    const id = requestId()

    fireEvent.pointerDown(tile, { button: 0 })
    fireEvent.click(referencesBox())

    expect(requestId()).toBe(id)
  })

  it('anchors the picker to the frame slots container when a slot opens it', () => {
    useGeneratorStore.setState({
      references: [],
      uploadsById: {},
      frames: { start: null, end: null },
    })

    const view = render(<FrameSlots />)
    const container = required(view.container.firstElementChild, 'frame slots container')

    fireEvent.click(screen.getByRole('button', { name: 'Start frame' }))

    expect(requestAnchor()).toBe(container)
  })

  it('replaces the start frame request when the end slot opens the picker', () => {
    useGeneratorStore.setState({
      references: [],
      uploadsById: {},
      frames: { start: 'missing-start', end: null },
    })

    const view = render(<FrameSlots />)
    const container = required(view.container.firstElementChild, 'frame slots container')

    fireEvent.click(screen.getByRole('button', { name: 'Start frame' }))

    const startRequest = useMediaPickerStore.getState().request

    expect(startRequest?.openerKey).toBe('frame:start')

    fireEvent.click(screen.getByRole('button', { name: 'End frame' }))

    const current = useMediaPickerStore.getState().request

    expect(current?.id).not.toBe(startRequest?.id)
    expect(current?.openerKey).toBe('frame:end')
    expect(current?.anchor).toBe(container)
  })
})

function pickMode(): PickerPickMode {
  return { kind: 'pick', onPick: vi.fn() }
}

function AnchorHarness(props: { anchorKey: string; children?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = ref.current

    if (isNil(element)) {
      return
    }

    return registerPickerAnchor(props.anchorKey, element)
  }, [props.anchorKey])

  return <div ref={ref}>{props.children}</div>
}

async function openAtAnchor(key: string): Promise<void> {
  await act(async () => {
    openMediaPicker({
      openerKey: `test:${key}`,
      kinds: ['image'],
      anchor: pickerAnchor(key),
      mode: pickMode(),
    })
  })

  await settlePicker()
}

function removeReferenceButton(): HTMLElement {
  return screen.getByRole('button', { name: 'Remove Image 1' })
}

describe('picker keeps open while removing a reference', () => {
  it('keeps the picker open when the references box sits outside the opener', async () => {
    render(
      <SwrTestProvider>
        <AnchorHarness anchorKey="generator" />
        <ReferencesBox />
        <MediaPicker />
      </SwrTestProvider>,
    )

    await openAtAnchor('generator')

    const id = requestId()
    const remove = removeReferenceButton()

    fireEvent.pointerDown(remove, { button: 0 })
    fireEvent.click(remove)

    expect(requestId()).toBe(id)
  })

  it('keeps the picker open in the image prompt bar', async () => {
    useImageGeneratorStore.setState({
      presetId: 'gemini-3.1-flash-image',
      references: [image.id],
      uploadsById: uploadsOf(image),
    })

    render(
      <SwrTestProvider>
        <AnchorHarness anchorKey="image-prompt">
          <ImageReferences />
        </AnchorHarness>
        <MediaPicker />
      </SwrTestProvider>,
    )

    await act(async () => {
      openReferencePicker()
    })

    await settlePicker()

    const id = requestId()
    const remove = screen.getByRole('button', { name: 'Remove image-1.png' })

    fireEvent.pointerDown(remove, { button: 0 })
    fireEvent.click(remove)

    expect(requestId()).toBe(id)
  })
})
