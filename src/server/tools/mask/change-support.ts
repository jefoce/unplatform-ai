import 'server-only'

import { isNil } from 'lodash-es'

import { keepAreaConnected } from './change-support-connect'
import {
  blurRadius,
  boxBlur,
  type SampleGrid,
  sampleGrid,
  type SearchBox,
  thresholdOf,
} from './change-support-grid'
import { nonZeroBounds } from './mask-band'
import type { RgbaPixels } from './pixels'
import { changeBandPx } from './safe-margin'

export interface ChangeSupportParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean
}

export interface ChangeSupportResult {
  core: Uint8Array
  difference: Uint8Array
}

interface SearchParams extends ChangeSupportParams {
  radius: number
}

interface MarkCellParams {
  core: Uint8Array
  difference: Uint8Array
  model: RgbaPixels
  isFullFrame: boolean
  box: SearchBox
  factor: number
  gx: number
  gy: number
}

interface MarkParams {
  core: Uint8Array
  difference: Uint8Array
  model: RgbaPixels
  isFullFrame: boolean
  grid: SampleGrid
  box: SearchBox
  factor: number
  threshold: number
}

interface CopyAreaParams {
  core: Uint8Array
  area: Uint8Array
  model: RgbaPixels
  isFullFrame: boolean
  width: number
  box: SearchBox
}

interface CopyPixelParams {
  core: Uint8Array
  area: Uint8Array
  model: RgbaPixels
  isFullFrame: boolean
  width: number
  x: number
  y: number
}

function searchBox(params: SearchParams): SearchBox | null {
  const { source, area, radius } = params
  const { width, height } = source
  const bounds = nonZeroBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return null
  }

  return {
    left: Math.max(0, bounds.left - radius),
    top: Math.max(0, bounds.top - radius),
    right: Math.min(width - 1, bounds.right + radius),
    bottom: Math.min(height - 1, bounds.bottom + radius),
  }
}

function copyPixel(params: CopyPixelParams): void {
  const { core, area, model, isFullFrame, width, x, y } = params
  const index = y * width + x

  if ((area[index] ?? 0) === 0) {
    return
  }

  if (!isFullFrame && (model.data[index * 4 + 3] ?? 0) === 0) {
    return
  }

  core[index] = 1
}

function copyArea(params: CopyAreaParams): void {
  const { core, area, model, isFullFrame, width, box } = params

  for (let y = box.top; y <= box.bottom; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      copyPixel({ core, area, model, isFullFrame, width, x, y })
    }
  }
}

function markCell(params: MarkCellParams): void {
  const { core, difference, model, isFullFrame, box, factor, gx, gy } = params
  const { width } = model
  const startX = box.left + gx * factor
  const startY = box.top + gy * factor
  const endX = Math.min(box.right, startX + factor)
  const endY = Math.min(box.bottom, startY + factor)

  for (let y = Math.max(box.top, startY); y <= endY; y += 1) {
    for (let x = Math.max(box.left, startX); x <= endX; x += 1) {
      const index = y * width + x

      if (!isFullFrame && (model.data[index * 4 + 3] ?? 0) === 0) {
        continue
      }

      core[index] = 1
      difference[index] = 1
    }
  }
}

function markGrid(params: MarkParams): void {
  const { core, difference, model, isFullFrame, grid, box, factor, threshold } = params

  for (let gy = 0; gy < grid.height; gy += 1) {
    for (let gx = 0; gx < grid.width; gx += 1) {
      if ((grid.values[gy * grid.width + gx] ?? 0) < threshold) {
        continue
      }

      markCell({ core, difference, model, isFullFrame, box, factor, gx, gy })
    }
  }
}

interface GridInputParams {
  source: RgbaPixels
  model: RgbaPixels
  search: SearchBox
  factor: number
}

function buildGrid(params: GridInputParams): SampleGrid {
  const raw = sampleGrid({
    source: params.source,
    model: params.model,
    box: params.search,
    factor: params.factor,
  })

  return boxBlur({ grid: raw, radius: blurRadius(params.factor) })
}

/**
 * Hard change support: the blurred colour difference between the model and
 * the source above the local noise floor, unioned with the painted area and
 * clipped to what the model covers.
 */
interface DifferenceCleanParams {
  difference: Uint8Array
  core: Uint8Array
}

function removeDisconnectedDifference(params: DifferenceCleanParams): void {
  const { difference, core } = params

  for (let index = 0; index < difference.length; index += 1) {
    if ((core[index] ?? 0) === 0) {
      difference[index] = 0
    }
  }
}

export function buildChangeSupport(params: ChangeSupportParams): ChangeSupportResult {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const search = searchBox({ ...params, radius: changeBandPx({ area, width, height }) })
  const core = new Uint8Array(width * height)
  const difference = new Uint8Array(width * height)

  if (isNil(search)) {
    return { core, difference }
  }

  const factor = Math.max(
    1,
    Math.floor(Math.max(search.right - search.left, search.bottom - search.top) / 512),
  )

  const grid = buildGrid({ source, model, search, factor })
  const threshold = thresholdOf({ grid, area, sourceWidth: width, box: search, factor })

  copyArea({ core, area, model, isFullFrame, width, box: search })
  markGrid({ core, difference, model, isFullFrame, grid, box: search, factor, threshold })
  keepAreaConnected({ core, area, box: search, width })
  removeDisconnectedDifference({ difference, core })

  return { core, difference }
}
