import 'server-only'

import { isNil } from 'lodash-es'

import {
  LIP_SYNC_MODEL_ID,
  packSpeech,
  SPEECH_SAMPLE_BYTES,
  SPEECH_SAMPLE_RATE,
  type SpeechFrames,
} from '@/core/scene/speech'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { findModelFilePath, isModelInstalled } from '../../models/store'
import { readVoice } from './session'

/** Below this the model hears no word. */
const MIN_SECONDS = 0.2

async function speechModelPath(): Promise<string> {
  const model = findBuiltinModel(LIP_SYNC_MODEL_ID)

  if (isNil(model) || !(await isModelInstalled(model))) {
    throw new ModelMissingError([LIP_SYNC_MODEL_ID])
  }

  return findModelFilePath({ model, suffix: '.onnx' })
}

/** The samples are mono floats at 16 kHz. */
export interface MakeSpeechParams {
  samples: Buffer
  signal?: AbortSignal
}

/** Turns a voice into mouth movement, on this computer. */
export async function makeSpeech(params: MakeSpeechParams): Promise<SpeechFrames> {
  const { samples, signal } = params
  const seconds = samples.length / SPEECH_SAMPLE_BYTES / SPEECH_SAMPLE_RATE

  if (samples.length % SPEECH_SAMPLE_BYTES !== 0) {
    throw new HttpError(400, 'Invalid voice')
  }

  if (seconds < MIN_SECONDS) {
    throw new HttpError(400, 'This voice file is too short')
  }

  const modelPath = await speechModelPath()
  const faces = await readVoice({ modelPath, samples, signal })

  return { seconds, frames: packSpeech(faces) }
}
