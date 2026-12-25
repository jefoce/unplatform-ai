import { groupBy, isEmpty, times } from 'lodash-es'

import { MAX_CLIP_SECONDS } from '@/core/scene/clip'
import { type SceneDocument, voicesOf } from '@/core/scene/scene-document'
import { mixIn, type StereoMix } from '@/core/scene/sound-mix'
import { SPEECH_SAMPLE_RATE } from '@/core/scene/speech'
import { wavFile } from '@/core/scene/wav-file'

import { type SoundFile, withSound } from './open-sound'

const CLIP_SAMPLE_RATE = 48_000

function readMono(voice: SoundFile): Promise<Float32Array> {
  return withSound({
    file: voice,
    context: new OfflineAudioContext(1, 1, SPEECH_SAMPLE_RATE),
    onOpen: async (sound) => {
      const context = new OfflineAudioContext(1, sound.length, SPEECH_SAMPLE_RATE)
      const source = context.createBufferSource()

      source.buffer = sound
      source.connect(context.destination)
      source.start()

      const mono = await context.startRendering()

      return mono.getChannelData(0)
    },
  })
}

interface ReadVoice {
  audioId: string
  samples: Promise<Float32Array>
}

/** The last voice, because moving it on the timeline reads it again and again. */
let last: ReadVoice | null = null

/** The whole file as one channel of plain samples, at the rate the speech model wants. */
export function monoVoice(voice: SoundFile): Promise<Float32Array> {
  if (last?.audioId === voice.audioId) {
    return last.samples
  }

  const samples = readMono(voice)

  last = { audioId: voice.audioId, samples }

  // A failed read is tried again the next time.
  samples.catch(() => {
    last = null
  })

  return samples
}

/** The part that can be heard when the voice starts to play at this second of the file. */
export function voicePart(samples: Float32Array, from: number): Float32Array<ArrayBuffer> {
  const first = Math.round(from * SPEECH_SAMPLE_RATE)

  return Float32Array.from(samples.subarray(first, first + MAX_CLIP_SECONDS * SPEECH_SAMPLE_RATE))
}

/**
 * All voices of a scene as one WAV file as long as the clip. Null when nobody speaks or it is muted.
 * Every file is opened once for everybody who uses it. Beside the open file there is only the mix,
 * whatever the number of speakers.
 */
export async function clipSound(scene: SceneDocument, signal?: AbortSignal): Promise<Blob | null> {
  const voices = voicesOf(scene)

  if (scene.isMuted === true || isEmpty(voices)) {
    return null
  }

  const length = scene.format.seconds * CLIP_SAMPLE_RATE
  const mix: StereoMix = [new Float32Array(length), new Float32Array(length)]
  const context = new OfflineAudioContext(1, 1, CLIP_SAMPLE_RATE)

  for (const speakers of Object.values(groupBy(voices, 'audioId'))) {
    const [file] = speakers

    if (file) {
      await withSound({
        file,
        context,
        signal,
        onOpen: (sound) => {
          const channels = times(sound.numberOfChannels, (channel) => {
            return sound.getChannelData(channel)
          })

          for (const { start, from, seconds } of speakers) {
            mixIn({ mix, channels, sampleRate: CLIP_SAMPLE_RATE, start, from, seconds })
          }
        },
      })
    }
  }

  return new Blob([wavFile(mix, CLIP_SAMPLE_RATE)])
}
