import { wanPreset } from './family'

// Happy Wan joins the Wan family and shares its durations and limits.
// Source: https://openrouter.ai/alibaba/happywan (read 2026-12-12).
export const HAPPYWAN = wanPreset({
  id: 'happywan',
  title: 'Happy Wan',
  modelId: 'alibaba/happywan',
  fallback: {
    duration_seconds_480p: 0.06,
    duration_seconds_720p: 0.12,
    duration_seconds_1080p: 0.24,
  },
})
