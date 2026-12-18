import { wanPreset } from './family'

// Happy Wan joins the Wan family. The model page says up to 45 s at 24 fps
// (https://openrouter.ai/alibaba/happywan, read 2026-12-12). Other limits stay
// from the Wan family until the live catalog gives their own numbers.
export const HAPPYWAN = wanPreset({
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
