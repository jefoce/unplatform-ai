import { clamp, isNil } from 'lodash-es'

/** Translation of the content inside the zoom layer, in layer pixels. */
export interface ZoomOffset {
  x: number
  y: number
}

/** Point in layer coordinates. */
export interface ZoomPoint {
  x: number
  y: number
}

/** Layer and content boxes the zoom math works with, in unscaled pixels. */
export interface ZoomView {
  layerWidth: number
  layerHeight: number
  contentLeft: number
  contentTop: number
  contentWidth: number
  contentHeight: number
}

/** Scale, the content translation it applies and whether the change animates. */
export interface ZoomState {
  scale: number
  offset: ZoomOffset
  isAnimated: boolean
}

/**
 * Zoom and pan kept while one record or preview item stays open.
 */
export interface ViewerZoom {
  scale: number
  offset: ZoomOffset
  aspect?: number
  view: ZoomView
}

interface RestoreZoomParams {
  saved: ViewerZoom | undefined
  view: ZoomView
  aspect: number | undefined
}

interface OffsetForCenterParams {
  view: ZoomView
  scale: number
  center: ZoomPoint
}

export const FIT_ZOOM: ZoomState = { scale: 1, offset: { x: 0, y: 0 }, isAnimated: true }

export const KEY_STEP = 1.5

export const EMPTY_VIEW: ZoomView = {
  layerWidth: 0,
  layerHeight: 0,
  contentLeft: 0,
  contentTop: 0,
  contentWidth: 0,
  contentHeight: 0,
}

interface ZoomAtPointParams {
  view: ZoomView
  currentScale: number
  nextScale: number
  currentOffset: ZoomOffset
  point: ZoomPoint
}

interface ClampOffsetParams {
  view: ZoomView
  scale: number
  offset: ZoomOffset
}

interface ZoomToParams {
  view: ZoomView
  current: ZoomState
  nextScale: number
  point: ZoomPoint
  maxScale: number
  isAnimated?: boolean
}

interface AxisParams {
  layerSize: number
  origin: number
  contentSize: number
  scale: number
  offset: number
}

const MIN_SCALE = 0.8

/** Keeps the scale at fit or above, never past the layer maximum. */
export function clampScale(scale: number, maxScale: number): number {
  return clamp(scale, MIN_SCALE, maxScale)
}

/** Offset that keeps the content point under the cursor at the next scale. */
export function zoomAtPoint(params: ZoomAtPointParams): ZoomOffset {
  const { view, currentScale, nextScale, currentOffset, point } = params
  const ratio = nextScale / currentScale
  const qx = point.x - view.contentLeft
  const qy = point.y - view.contentTop

  return {
    x: qx - (qx - currentOffset.x) * ratio,
    y: qy - (qy - currentOffset.y) * ratio,
  }
}

function clampAxis(params: AxisParams): number {
  const { layerSize, origin, contentSize, scale, offset } = params
  const scaled = contentSize * scale

  if (scaled <= layerSize) {
    return (layerSize - scaled) / 2 - origin
  }

  return clamp(offset, layerSize - origin - scaled, -origin)
}

/** Scale, cursor zoom and clamp in one step for the next scale. */
export function zoomTo(params: ZoomToParams): ZoomState {
  const { view, current, nextScale, point, maxScale, isAnimated = false } = params
  const scale = clampScale(nextScale, maxScale)

  const offset = clampOffset({
    view,
    scale,
    offset: zoomAtPoint({
      view,
      currentScale: current.scale,
      nextScale: scale,
      currentOffset: current.offset,
      point,
    }),
  })

  return { scale, offset, isAnimated }
}

/**
 * Centers content smaller than the layer, keeps larger content inside it.
 */
export function clampOffset(params: ClampOffsetParams): ZoomOffset {
  const { view, scale, offset } = params

  return {
    x: clampAxis({
      layerSize: view.layerWidth,
      origin: view.contentLeft,
      contentSize: view.contentWidth,
      scale,
      offset: offset.x,
    }),
    y: clampAxis({
      layerSize: view.layerHeight,
      origin: view.contentTop,
      contentSize: view.contentHeight,
      scale,
      offset: offset.y,
    }),
  }
}

/**
 * True when two image ratios are close enough to keep the same pan.
 */
export function isSameAspect(left: number | undefined, right: number | undefined): boolean {
  if (isNil(left) || isNil(right)) {
    return true
  }

  return Math.abs(left - right) <= Math.max(left, right) * 0.005
}

/**
 * Content point under the layer center, as a fraction of the content box.
 */
export function centerOf(zoom: Pick<ZoomState, 'scale' | 'offset'>, view: ZoomView): ZoomPoint {
  const width = view.contentWidth * zoom.scale
  const height = view.contentHeight * zoom.scale

  if (width === 0 || height === 0) {
    return { x: 0.5, y: 0.5 }
  }

  return {
    x: (view.layerWidth / 2 - view.contentLeft - zoom.offset.x) / width,
    y: (view.layerHeight / 2 - view.contentTop - zoom.offset.y) / height,
  }
}

/**
 * Offset that puts a content fraction back under the layer center.
 */
function offsetForCenter(params: OffsetForCenterParams): ZoomOffset {
  const { view, scale, center } = params

  return clampOffset({
    view,
    scale,
    offset: {
      x: view.layerWidth / 2 - view.contentLeft - center.x * view.contentWidth * scale,
      y: view.layerHeight / 2 - view.contentTop - center.y * view.contentHeight * scale,
    },
  })
}

/**
 * Keeps the pan when the ratio matches, otherwise recenters the same relative point.
 */
export function restoreZoom(params: RestoreZoomParams): ZoomState {
  const { saved, view, aspect } = params

  if (isNil(saved)) {
    return FIT_ZOOM
  }

  const isAnimated = false
  const hasShape = saved.view.contentWidth > 0 && saved.view.contentHeight > 0

  if (isSameAspect(saved.aspect, aspect) || !hasShape) {
    return { scale: saved.scale, offset: saved.offset, isAnimated }
  }

  const center = centerOf(saved, saved.view)

  return {
    scale: saved.scale,
    offset: offsetForCenter({ view, scale: saved.scale, center }),
    isAnimated,
  }
}
