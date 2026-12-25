import type { VideoPreset } from '../types'
import { wanPreset } from './family'

// Happy Wan joins the Wan family. The model page says up to 45 s at 24 fps
// (https://openrouter.ai/alibaba/happywan, read 2026-12-12). Other limits stay
// from the Wan family until the live catalog gives their own numbers.
const HAPPYWAN_BASE = wanPreset({
  id: 'happywan',
  title: 'Happy Wan',
  modelId: 'alibaba/happywan',
  duration: { min: 2, max: 45, default: 5, options: [2, 5, 10, 15, 20, 30, 45] },
  fallback: {
    duration_seconds_480p: 0.05,
    duration_seconds_720p: 0.1,
    duration_seconds_1080p: 0.2,
    input_video_seconds_480p: 0.05,
    input_video_seconds_720p: 0.1,
    input_video_seconds_1080p: 0.2,
  },
})

// Clips from 2 to 45 s, no duration in an edit: https://docs.dev.runwayml.com/assets/inputs.
// Whole seconds bill on both sides: https://wavespeed.ai/models/alibaba/happywan/video-edit
// (both read 2026-12-23, from other providers of the same model).
export const HAPPYWAN: VideoPreset = {
  ...HAPPYWAN_BASE,
  edit: {
    task: 'edit',
    isChecked: false,
    clip: { minSec: 2, maxSec: 45, maxBytes: 100 * 1024 * 1024, minSidePx: 240 },
    format: null,
    inlineMaxBytes: null,
    images: 10,
    hasResolution: true,
    hasSeed: true,
    sendsDuration: false,
    billsInput: true,
    billsWholeSeconds: true,
  },
}
