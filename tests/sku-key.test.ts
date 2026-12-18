import { describe, expect, it } from 'vitest'

import { VIDEO_PRESETS } from '../src/core/presets'
import { primaryBinding } from '../src/core/presets/common/bindings'
import { skuKey } from '../src/core/pricing/sku'
import type { Dict } from '../src/core/utility-types'
import { required } from './helpers/required'

/**
 * Keys recorded from the per-preset key functions before the SKU rules replaced them.
 */
const EXPECTED: Dict<Dict<string>> = {
  'wan-3.0': {
    '480p|true|true': 'duration_seconds_480p',
    '480p|true|false': 'duration_seconds_480p',
    '480p|false|true': 'duration_seconds_480p',
    '480p|false|false': 'duration_seconds_480p',
    '720p|true|true': 'duration_seconds_720p',
    '720p|true|false': 'duration_seconds_720p',
    '720p|false|true': 'duration_seconds_720p',
    '720p|false|false': 'duration_seconds_720p',
    '1080p|true|true': 'duration_seconds_1080p',
    '1080p|true|false': 'duration_seconds_1080p',
    '1080p|false|true': 'duration_seconds_1080p',
    '1080p|false|false': 'duration_seconds_1080p',
  },
  'wan-3.0-prime': {
    '480p|true|true': 'duration_seconds_480p',
    '480p|true|false': 'duration_seconds_480p',
    '480p|false|true': 'duration_seconds_480p',
    '480p|false|false': 'duration_seconds_480p',
    '720p|true|true': 'duration_seconds_720p',
    '720p|true|false': 'duration_seconds_720p',
    '720p|false|true': 'duration_seconds_720p',
    '720p|false|false': 'duration_seconds_720p',
    '1080p|true|true': 'duration_seconds_1080p',
    '1080p|true|false': 'duration_seconds_1080p',
    '1080p|false|true': 'duration_seconds_1080p',
    '1080p|false|false': 'duration_seconds_1080p',
  },
  happywan: {
    '480p|true|true': 'duration_seconds_480p',
    '480p|true|false': 'duration_seconds_480p',
    '480p|false|true': 'duration_seconds_480p',
    '480p|false|false': 'duration_seconds_480p',
    '720p|true|true': 'duration_seconds_720p',
    '720p|true|false': 'duration_seconds_720p',
    '720p|false|true': 'duration_seconds_720p',
    '720p|false|false': 'duration_seconds_720p',
    '1080p|true|true': 'duration_seconds_1080p',
    '1080p|true|false': 'duration_seconds_1080p',
    '1080p|false|true': 'duration_seconds_1080p',
    '1080p|false|false': 'duration_seconds_1080p',
  },
  'seedance-2.0': {
    '480p|true|true': 'video_tokens_with_video_input',
    '480p|true|false': 'video_tokens',
    '480p|false|true': 'video_tokens_with_video_input',
    '480p|false|false': 'video_tokens_without_audio',
    '720p|true|true': 'video_tokens_with_video_input',
    '720p|true|false': 'video_tokens',
    '720p|false|true': 'video_tokens_with_video_input',
    '720p|false|false': 'video_tokens_without_audio',
    '1080p|true|true': 'video_tokens_1080p_with_video_input',
    '1080p|true|false': 'video_tokens_1080p',
    '1080p|false|true': 'video_tokens_1080p_with_video_input',
    '1080p|false|false': 'video_tokens_1080p',
    '4K|true|true': 'video_tokens_4k_with_video_input',
    '4K|true|false': 'video_tokens_4k',
    '4K|false|true': 'video_tokens_4k_with_video_input',
    '4K|false|false': 'video_tokens_4k',
  },
  'seedance-2.0-mini': {
    '480p|true|true': 'video_tokens_with_video_input',
    '480p|true|false': 'video_tokens',
    '480p|false|true': 'video_tokens_with_video_input',
    '480p|false|false': 'video_tokens_without_audio',
    '720p|true|true': 'video_tokens_with_video_input',
    '720p|true|false': 'video_tokens',
    '720p|false|true': 'video_tokens_with_video_input',
    '720p|false|false': 'video_tokens_without_audio',
  },
  'seedance-2.5': {
    '480p|true|true': 'video_tokens_with_video_input',
    '480p|true|false': 'video_tokens',
    '480p|false|true': 'video_tokens_with_video_input',
    '480p|false|false': 'video_tokens_without_audio',
    '720p|true|true': 'video_tokens_with_video_input',
    '720p|true|false': 'video_tokens',
    '720p|false|true': 'video_tokens_with_video_input',
    '720p|false|false': 'video_tokens_without_audio',
    '1080p|true|true': 'video_tokens_with_video_input',
    '1080p|true|false': 'video_tokens',
    '1080p|false|true': 'video_tokens_with_video_input',
    '1080p|false|false': 'video_tokens_without_audio',
  },
  'seedance-2.5-flash': {
    '480p|true|true': 'video_tokens_with_video_input',
    '480p|true|false': 'video_tokens',
    '480p|false|true': 'video_tokens_with_video_input',
    '480p|false|false': 'video_tokens_without_audio',
    '720p|true|true': 'video_tokens_with_video_input',
    '720p|true|false': 'video_tokens',
    '720p|false|true': 'video_tokens_with_video_input',
    '720p|false|false': 'video_tokens_without_audio',
  },
  'flux-3-1-video': {
    '720p|true|true': 'duration_seconds_720p',
    '720p|true|false': 'duration_seconds_720p',
    '720p|false|true': 'duration_seconds_720p',
    '720p|false|false': 'duration_seconds_720p',
    '1080p|true|true': 'duration_seconds_1080p',
    '1080p|true|false': 'duration_seconds_1080p',
    '1080p|false|true': 'duration_seconds_1080p',
    '1080p|false|false': 'duration_seconds_1080p',
    '2K|true|true': 'duration_seconds_2K',
    '2K|true|false': 'duration_seconds_2K',
    '2K|false|true': 'duration_seconds_2K',
    '2K|false|false': 'duration_seconds_2K',
    '4K|true|true': 'duration_seconds_4K',
    '4K|true|false': 'duration_seconds_4K',
    '4K|false|true': 'duration_seconds_4K',
    '4K|false|false': 'duration_seconds_4K',
  },
  'gemini-omni-1.2-flash': {
    '360p|true|true': 'video_tokens_with_video_input',
    '360p|true|false': 'video_tokens',
    '360p|false|true': 'video_tokens_with_video_input',
    '360p|false|false': 'video_tokens_without_audio',
    '480p|true|true': 'video_tokens_with_video_input',
    '480p|true|false': 'video_tokens',
    '480p|false|true': 'video_tokens_with_video_input',
    '480p|false|false': 'video_tokens_without_audio',
    '720p|true|true': 'video_tokens_with_video_input',
    '720p|true|false': 'video_tokens',
    '720p|false|true': 'video_tokens_with_video_input',
    '720p|false|false': 'video_tokens_without_audio',
    '1080p|true|true': 'video_tokens_with_video_input',
    '1080p|true|false': 'video_tokens',
    '1080p|false|true': 'video_tokens_with_video_input',
    '1080p|false|false': 'video_tokens_without_audio',
    '2K|true|true': 'video_tokens_with_video_input',
    '2K|true|false': 'video_tokens',
    '2K|false|true': 'video_tokens_with_video_input',
    '2K|false|false': 'video_tokens_without_audio',
    '4K|true|true': 'video_tokens_with_video_input',
    '4K|true|false': 'video_tokens',
    '4K|false|true': 'video_tokens_with_video_input',
    '4K|false|false': 'video_tokens_without_audio',
  },
  'minimax-h3': {
    '720p|true|true': 'duration_seconds_720p',
    '720p|true|false': 'duration_seconds_720p',
    '720p|false|true': 'duration_seconds_720p',
    '720p|false|false': 'duration_seconds_720p',
    '1080p|true|true': 'duration_seconds_1080p',
    '1080p|true|false': 'duration_seconds_1080p',
    '1080p|false|true': 'duration_seconds_1080p',
    '1080p|false|false': 'duration_seconds_1080p',
  },
}

const COMBINATIONS = [
  [true, true],
  [true, false],
  [false, true],
  [false, false],
] as const

describe('skuKey', () => {
  it('returns the recorded key for every preset combination', () => {
    for (const preset of VIDEO_PRESETS) {
      const expected = required(EXPECTED[preset.id], preset.id)

      for (const resolution of preset.resolutions) {
        for (const [isAudio, hasVideoInput] of COMBINATIONS) {
          const label = `${preset.id} ${resolution} audio=${isAudio} video=${hasVideoInput}`

          expect(
            skuKey(primaryBinding(preset).pricing, { resolution, audio: isAudio, hasVideoInput }),
            label,
          ).toBe(expected[`${resolution}|${isAudio}|${hasVideoInput}`])
        }
      }
    }
  })
})
