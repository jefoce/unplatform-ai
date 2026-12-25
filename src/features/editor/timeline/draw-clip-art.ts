import { isEmpty, isNil } from 'lodash-es'

import type { EditorClipKind } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

/** Pictures in one filmstrip, see `STRIP_CELLS` on the server. */
const STRIP_CELLS = 40

/** Share of a video clip the waveform takes at the bottom. */
const VIDEO_WAVE = 0.38
const BAR_PX = 2

interface ClipArtParams {
  canvas: HTMLCanvasElement
  size: PixelSize
  kind: EditorClipKind
  picture: HTMLImageElement | null
  peaks: number[]
  sourceDurationSec: number
  fromSec: number
  lengthSec: number
}

function drawPictures(context: CanvasRenderingContext2D, params: ClipArtParams): void {
  const { picture, size, kind, sourceDurationSec, fromSec, lengthSec } = params

  if (isNil(picture)) {
    return
  }

  const cells = kind === 'video' ? STRIP_CELLS : 1
  const cellWidth = picture.naturalWidth / cells
  const slot = Math.max(12, (cellWidth / picture.naturalHeight) * size.height)

  for (let x = 0; x < size.width; x += slot) {
    const second = fromSec + ((x + slot / 2) / size.width) * lengthSec
    const share = sourceDurationSec > 0 ? second / sourceDurationSec : 0
    const cell = Math.min(cells - 1, Math.max(0, Math.floor(share * cells)))

    context.drawImage(
      picture,
      ...([cell * cellWidth, 0, cellWidth, picture.naturalHeight] as const),
      ...([x, 0, slot, size.height] as const),
    )
  }
}

function drawWave(context: CanvasRenderingContext2D, params: ClipArtParams): void {
  const { peaks, size, kind, sourceDurationSec, fromSec, lengthSec, canvas } = params

  if (isEmpty(peaks) || sourceDurationSec <= 0) {
    return
  }

  const waveHeight = kind === 'audio' ? size.height : size.height * VIDEO_WAVE
  const top = size.height - waveHeight
  const style = getComputedStyle(canvas)

  if (kind !== 'audio') {
    context.fillStyle = style.getPropertyValue('--color-scrim')
    context.fillRect(0, top, size.width, waveHeight)
  }

  context.fillStyle = style.getPropertyValue('--color-teal')

  for (let x = 0; x < size.width; x += BAR_PX + 1) {
    const from = ((fromSec + (x / size.width) * lengthSec) / sourceDurationSec) * peaks.length
    const to = from + ((BAR_PX + 1) / size.width) * (lengthSec / sourceDurationSec) * peaks.length
    const part = peaks.slice(Math.floor(from), Math.max(Math.floor(from) + 1, Math.ceil(to)))
    const bar = Math.max(1, Math.max(0, ...part) * waveHeight * 0.9)

    context.fillRect(x, top + (waveHeight - bar) / 2, BAR_PX, bar)
  }
}

/** Paints the inside of a clip at screen resolution. */
export function drawClipArt(params: ClipArtParams): void {
  const { canvas, size } = params
  const density = Math.min(2, window.devicePixelRatio)
  const context = canvas.getContext('2d')

  canvas.width = Math.round(size.width * density)
  canvas.height = Math.round(size.height * density)

  if (isNil(context)) {
    return
  }

  context.scale(density, density)
  drawPictures(context, params)
  drawWave(context, params)
}
