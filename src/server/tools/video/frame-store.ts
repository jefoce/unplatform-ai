import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { VIDEO_FRAME_WINDOW } from '@/core/constants'

export interface StoredFrame {
  buffer: Buffer | null
  file: string | null
  bytes: number
}

export interface FrameStoreParams {
  dir: string
  budgetBytes: number
}

export interface FrameStore {
  put(frame: Buffer): Promise<StoredFrame>
  take(frame: StoredFrame): Promise<Buffer>
  drop(frame: StoredFrame): Promise<void>
}

interface FrameStoreState {
  dir: string
  budgetBytes: number
  heldBytes: number
  heldFrames: number
  nextIndex: number
  hasLoggedSpill: boolean
}

/**
 * Holds at most the frame window in memory and spills the rest.
 * The budget is only the byte limit, never a reason to hold more frames.
 */
export function createFrameStore(params: FrameStoreParams): FrameStore {
  const state: FrameStoreState = {
    dir: params.dir,
    budgetBytes: params.budgetBytes,
    heldBytes: 0,
    heldFrames: 0,
    nextIndex: 0,
    hasLoggedSpill: false,
  }

  async function spill(frame: Buffer): Promise<StoredFrame> {
    if (!state.hasLoggedSpill) {
      state.hasLoggedSpill = true
      console.warn(`[unplatform-ai] tool frames spilled to disk at ${state.dir}`)
    }

    await fs.mkdir(state.dir, { recursive: true })

    const file = path.join(state.dir, `frame-${String(state.nextIndex).padStart(6, '0')}.rgb`)

    state.nextIndex += 1
    await fs.writeFile(file, frame)

    return { buffer: null, file, bytes: frame.length }
  }

  return {
    async put(frame: Buffer): Promise<StoredFrame> {
      const hasWindowRoom = state.heldFrames < VIDEO_FRAME_WINDOW
      const hasBudget = state.heldBytes + frame.length <= state.budgetBytes

      if (hasWindowRoom && hasBudget) {
        state.heldBytes += frame.length
        state.heldFrames += 1

        return { buffer: frame, file: null, bytes: frame.length }
      }

      return spill(frame)
    },
    async take(stored: StoredFrame): Promise<Buffer> {
      if (!isNil(stored.buffer)) {
        return stored.buffer
      }

      if (isNil(stored.file)) {
        throw new Error('The stored frame has no data')
      }

      return fs.readFile(stored.file)
    },
    async drop(stored: StoredFrame): Promise<void> {
      if (!isNil(stored.buffer)) {
        state.heldBytes -= stored.bytes
        state.heldFrames -= 1
        stored.buffer = null

        return
      }

      if (!isNil(stored.file)) {
        await fs.unlink(stored.file).catch(() => {
          return null
        })

        stored.file = null
      }
    },
  }
}
