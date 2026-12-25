/** The model reads a stretch at once, so a stretch must fit into memory. */
const CHUNK_SEC_MIN = 14
const CHUNK_SEC_MAX = 26

/** Sound is searched for a quiet place in blocks of this length. */
const BLOCK_SEC = 0.05

export interface SoundChunk {
  fromSample: number
  sampleCount: number
}

interface SpeechSound {
  samples: Int16Array
  rate: number
}

function loudness(samples: Int16Array, chunk: SoundChunk): number {
  let sum = 0

  for (let at = 0; at < chunk.sampleCount; at += 1) {
    sum += Math.abs(samples[chunk.fromSample + at] ?? 0)
  }

  return sum
}

/** Cuts a long recording at its quietest places, so no word is cut in two. */
export function speechChunks(sound: SpeechSound): SoundChunk[] {
  const { samples, rate } = sound
  const block = Math.round(BLOCK_SEC * rate)
  const chunks: SoundChunk[] = []
  let fromSample = 0

  while (samples.length - fromSample > CHUNK_SEC_MAX * rate) {
    let cut = fromSample + CHUNK_SEC_MAX * rate
    let quietest = Infinity

    for (
      let at = fromSample + CHUNK_SEC_MIN * rate;
      at + block <= fromSample + CHUNK_SEC_MAX * rate;
      at += block
    ) {
      const level = loudness(samples, { fromSample: at, sampleCount: block })

      if (level < quietest) {
        quietest = level
        cut = at + Math.round(block / 2)
      }
    }

    chunks.push({ fromSample, sampleCount: cut - fromSample })
    fromSample = cut
  }

  if (samples.length > fromSample) {
    chunks.push({ fromSample, sampleCount: samples.length - fromSample })
  }

  return chunks
}
