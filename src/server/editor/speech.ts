import 'server-only'

import fs from 'node:fs/promises'

import { z } from 'zod'

import { FFMPEG_TIMEOUTS } from '@/core/constants'
import { SpokenWordSchema } from '@/core/editor/api'
import type { SpokenWord } from '@/core/editor/captions'
import { speechChunks } from '@/core/editor/speech-chunks'

import { runFfmpeg } from '../media/ffmpeg'
import { assertSpeechModel, transcribe } from '../tools/speech/engine'
import { soundModelLimiter } from './sound-model-limiter'
import { cachedFile } from './source-cache'
import { probeSource } from './source-probe'

/** What the model expects. */
const SPEECH_RATE = 16_000

/** Raise it when the model or the way words are read changes. */
const SPEECH_VERSION = 1

const SpokenWordsSchema = z.array(SpokenWordSchema)

interface ListenParams {
  signal: AbortSignal
  onProgress: (percent: number) => void
}

interface ListenFileParams extends ListenParams {
  source: string

  /** Place for the sound the model reads. */
  wav: string
}

const WAV_HEADER_BYTES = 44

async function listen(params: ListenFileParams): Promise<SpokenWord[]> {
  const { source, wav, signal, onProgress } = params

  await runFfmpeg({
    args: [
      ...['-i', source, '-vn', '-sn', '-map', '0:a:0', '-ac', '1', '-ar', String(SPEECH_RATE)],
      // Without this the header grows by a text block and the samples start later.
      ...['-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'pcm_s16le', '-y', wav],
    ],
    timeoutMs: FFMPEG_TIMEOUTS.videoEncode,
    signal,
  })

  const data = (await fs.readFile(wav)).subarray(WAV_HEADER_BYTES)
  const samples = new Int16Array(new Uint8Array(data).buffer, 0, Math.floor(data.length / 2))
  const chunks = speechChunks({ samples, rate: SPEECH_RATE })

  return transcribe({
    file: { path: wav, headerBytes: WAV_HEADER_BYTES, rate: SPEECH_RATE },
    chunks,
    signal,
    onProgress,
  })
}

/** Spoken words of a source. The result is kept, so new captions of the same file come at once. */
export async function sourceWords(ref: string, params: ListenParams): Promise<SpokenWord[]> {
  await assertSpeechModel()

  const file = await cachedFile({
    ref,
    name: `speech-${SPEECH_VERSION}.json`,
    build: async (source, target) => {
      const { hasAudio } = await probeSource(source)
      const wav = `${target}.wav`
      let words: SpokenWord[] = []

      try {
        if (hasAudio) {
          words = await soundModelLimiter.run(() => {
            params.signal.throwIfAborted()

            return listen({ ...params, source, wav })
          })
        }

        await fs.writeFile(target, JSON.stringify(words), { mode: 0o600 })
      } finally {
        await fs.rm(wav, { force: true })
      }
    },
  })

  return SpokenWordsSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))
}
