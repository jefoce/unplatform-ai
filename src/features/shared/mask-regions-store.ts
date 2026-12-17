'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import {
  linkRegionRef,
  type MaskRegion,
  regionsFromCount,
  unlinkRegionRef,
} from '@/core/mask/regions'

interface MaskRegionsStore {
  regions: MaskRegion[]
  setRegions: (regions: MaskRegion[]) => void
  link: (regionIndex: number, refId: string) => void
  unlink: (regionIndex: number, refId: string) => void
}

/**
 * Region links for the open mask editor, read by the image generator on submit.
 */
export const useMaskRegionsStore = create<MaskRegionsStore>((set) => {
  return {
    regions: [],
    setRegions: (regions) => {
      set({ regions })
    },
    link: (regionIndex, refId) => {
      set((state) => {
        return { regions: linkRegionRef({ regions: state.regions, regionIndex, refId }) }
      })
    },
    unlink: (regionIndex, refId) => {
      set((state) => {
        return { regions: unlinkRegionRef({ regions: state.regions, regionIndex, refId }) }
      })
    },
  }
})

/**
 * Grows the region list to match the mask slots. A shrinking slot count keeps
 * the links, so a reload cannot drop them.
 */
export function syncMaskRegionCount(count: number): void {
  const current = useMaskRegionsStore.getState().regions

  if (current.length >= count) {
    return
  }

  const next = regionsFromCount(count).map((region) => {
    const previous = current.find((entry) => {
      return entry.index === region.index
    })

    if (isNil(previous)) {
      return region
    }

    return { ...region, refIds: previous.refIds }
  })

  useMaskRegionsStore.setState({ regions: next })
}
