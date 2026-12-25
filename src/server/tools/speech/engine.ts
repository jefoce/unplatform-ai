import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SpokenWordSchema } from '@/core/editor/api'
import type { SpokenWord } from '@/core/editor/captions'
import type { SoundChunk } from '@/core/editor/speech-chunks'
import { SPEECH_MODEL_ID } from '@/core/models/model-types'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { isModelInstalled, modelDir } from '../../models/store'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'

const TOOL = 'speech'

const WordsReplySchema = z.object({
  type: z.literal('words'),
  words: z.array(SpokenWordSchema),
})

/** Files of the installed model. The first run asks for the download instead. */
async function modelFiles(): Promise<Record<string, string>> {
  const model = findBuiltinModel(SPEECH_MODEL_ID)

  if (isNil(model)) {
    throw new HttpError(409, 'The captions model is not available yet')
  }

  if (!(await isModelInstalled(model))) {
    throw new ModelMissingError([model.id])
  }

  const dir = modelDir(model)

  return {
    featuresPath: path.join(dir, 'nemo128.onnx'),
    encoderPath: path.join(dir, 'encoder-model.int8.onnx'),
    decoderPath: path.join(dir, 'decoder_joint-model.int8.onnx'),
    vocabularyPath: path.join(dir, 'vocab.txt'),
  }
}

/** Fails early when the model is not installed, before any sound is prepared. */
export async function assertSpeechModel(): Promise<void> {
  await modelFiles()
}

const BYTES_PER_SAMPLE = 2

interface SpeechFile {
  path: string

  /** Bytes before the first sample. */
  headerBytes: number

  /** Samples per second. The model wants 16-bit mono. */
  rate: number
}

interface TranscribeParams {
  file: SpeechFile
  chunks: SoundChunk[]
  signal: AbortSignal
  onProgress: (percent: number) => void
}

/** Words of a recording with their times. The same engine pool as every other local tool. */
export async function transcribe(params: TranscribeParams): Promise<SpokenWord[]> {
  const { file, chunks, signal, onProgress } = params
  const files = await modelFiles()
  const modelPath = files.encoderPath ?? ''

  const modelId = modelPool.register<InferClient>({
    tool: TOOL,
    modelPath,
    spawn: () => {
      return spawnEngine(engineEntry(TOOL))
    },
    createClient: (spawn) => {
      return createInferClient({ spawn, tool: TOOL, modelPath })
    },
  })

  return withModel(modelId, async (client: InferClient) => {
    const words: SpokenWord[] = []

    for (const [index, chunk] of chunks.entries()) {
      signal.throwIfAborted()

      const reply = await client.request({
        message: {
          type: 'transcribe',
          ...files,
          soundPath: file.path,
          fromByte: file.headerBytes + chunk.fromSample * BYTES_PER_SAMPLE,
          sampleCount: chunk.sampleCount,
        },
        signal,
      })

      const startSec = chunk.fromSample / file.rate

      for (const word of WordsReplySchema.parse(reply).words) {
        words.push({
          text: word.text,
          fromSec: startSec + word.fromSec,
          toSec: startSec + word.toSec,
        })
      }

      onProgress(((index + 1) / chunks.length) * 100)
    }

    return words
  })
}
