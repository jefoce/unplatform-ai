import 'server-only'

import type { SearchBox } from './change-support-grid'

export interface ConnectedParams {
  core: Uint8Array
  area: Uint8Array
  box: SearchBox
  width: number
}

interface FloodParams extends ConnectedParams {
  reachable: Uint8Array
  queue: Int32Array
  head: number
  tail: number
}

interface FloodCellParams {
  core: Uint8Array
  box: SearchBox
  width: number
  reachable: Uint8Array
  queue: Int32Array
  tail: number
  local: number
}

interface SeedParams extends ConnectedParams {
  reachable: Uint8Array
  queue: Int32Array
}

interface DropParams extends ConnectedParams {
  reachable: Uint8Array
}

const NEIGHBOR_OFFSETS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const

function seedArea(params: SeedParams): number {
  const { core, area, box, width, reachable, queue } = params
  const boxWidth = box.right - box.left + 1
  let tail = 0

  for (let y = box.top; y <= box.bottom; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      const index = y * width + x

      if ((area[index] ?? 0) === 0 || (core[index] ?? 0) === 0) {
        continue
      }

      const local = (y - box.top) * boxWidth + (x - box.left)

      if (reachable[local] === 1) {
        continue
      }

      reachable[local] = 1
      queue[tail] = local
      tail += 1
    }
  }

  return tail
}

function floodCell(params: FloodCellParams): number {
  const { core, box, width, reachable, queue, local } = params
  let tail = params.tail
  const boxWidth = box.right - box.left + 1
  const x = box.left + (local % boxWidth)
  const y = box.top + Math.floor(local / boxWidth)

  for (const [dx, dy] of NEIGHBOR_OFFSETS) {
    const nx = x + dx
    const ny = y + dy

    if (nx < box.left || nx > box.right || ny < box.top || ny > box.bottom) {
      continue
    }

    const neighbor = (ny - box.top) * boxWidth + (nx - box.left)

    if (reachable[neighbor] === 1 || (core[ny * width + nx] ?? 0) === 0) {
      continue
    }

    reachable[neighbor] = 1
    queue[tail] = neighbor
    tail += 1
  }

  return tail
}

function floodArea(params: FloodParams): void {
  let { head, tail } = params

  while (head < tail) {
    const local = params.queue[head] ?? 0

    head += 1

    tail = floodCell({
      core: params.core,
      box: params.box,
      width: params.width,
      reachable: params.reachable,
      queue: params.queue,
      tail,
      local,
    })
  }
}

function dropUnreachable(params: DropParams): void {
  const { core, box, width, reachable } = params
  const boxWidth = box.right - box.left + 1

  for (let y = box.top; y <= box.bottom; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      const index = y * width + x

      if ((core[index] ?? 0) === 0) {
        continue
      }

      const local = (y - box.top) * boxWidth + (x - box.left)

      if (reachable[local] === 1) {
        continue
      }

      core[index] = 0
    }
  }
}

export function keepAreaConnected(params: ConnectedParams): void {
  const { box } = params
  const boxWidth = box.right - box.left + 1
  const boxHeight = box.bottom - box.top + 1
  const reachable = new Uint8Array(boxWidth * boxHeight)
  const queue = new Int32Array(boxWidth * boxHeight)
  const tail = seedArea({ ...params, reachable, queue })

  floodArea({ ...params, reachable, queue, head: 0, tail })
  dropUnreachable({ ...params, reachable })
}
