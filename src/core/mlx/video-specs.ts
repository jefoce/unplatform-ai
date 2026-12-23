import type { UpaiSizeMap } from '../protocol/upai'

interface SecondsRange {
  min: number
  max: number
  default: number
  step: number
}

export interface MlxVideoSpec {
  sizes: UpaiSizeMap
  seconds: SecondsRange
  hasEndFrame: boolean

  /** Can choose between the fast and the finer picture decoder. */
  hasDecoderChoice: boolean
}

/** Multiples of 64: the first pass of the LTX pipeline runs at half size. */
export const LTX_VIDEO: MlxVideoSpec = {
  sizes: {
    '480p': { '16:9': '832x448', '9:16': '448x832', '1:1': '640x640' },
    '720p': { '16:9': '1280x704', '9:16': '704x1280', '1:1': '960x960' },
    '1080p': { '16:9': '1920x1088', '9:16': '1088x1920', '1:1': '1408x1408' },
  },
  seconds: { min: 2, max: 10, default: 5, step: 1 },
  hasEndFrame: true,
  hasDecoderChoice: true,
}

/** 544 and 768 on the short side are the two sizes H3 and its speed LoRAs were trained at. */
export const H3_VIDEO: MlxVideoSpec = {
  sizes: {
    '544p': { '16:9': '960x544', '9:16': '544x960', '1:1': '544x544' },
    '768p': { '16:9': '1344x768', '9:16': '768x1344', '1:1': '768x768' },
  },
  seconds: { min: 5, max: 14, default: 5, step: 1 },
  hasEndFrame: false,
  hasDecoderChoice: false,
}
