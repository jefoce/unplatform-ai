import 'server-only'

import { createHash } from 'node:crypto'

import { isEmpty, isNil } from 'lodash-es'

import type { BuiltinModel } from '@/core/models/model-schema'
import { LIP_SYNC_MODEL_ID } from '@/core/scene/speech'
import { hasWords, letterNumbers, spokenText, withoutQuietEnds } from '@/core/scene/spoken-text'
import { maxLineOf, VOICE_MODEL_ID, type VoiceLine } from '@/core/scene/voice-line'
import { wavFile } from '@/core/scene/wav-file'
import type { UploadItem } from '@/core/schemas/upload-item'
import { ModelMissingError } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { findBuiltinModel } from '../../models/manifest'
import { isModelInstalled, modelFilePath } from '../../models/store'
import { saveFileUpload } from '../../repos/uploads'
import { speakLine } from './session'
import { readLetters, readVoiceSettings, readVoiceStyle } from './voice-files'

/** A typed line needs both models. Asking for them together saves a second dialog. */
async function voiceModel(): Promise<BuiltinModel> {
  const missing: string[] = []

  for (const id of [VOICE_MODEL_ID, LIP_SYNC_MODEL_ID]) {
    const model = findBuiltinModel(id)

    if (isNil(model) || !(await isModelInstalled(model))) {
      missing.push(id)
    }
  }

  const model = findBuiltinModel(VOICE_MODEL_ID)

  if (isNil(model) || !isEmpty(missing)) {
    throw new ModelMissingError(missing)
  }

  return model
}

const QUIET_SECONDS = 0.1
const NAME_LETTERS = 40

/** The name says that nobody spoke this, wherever the file ends up. */
function fileName(text: string): string {
  const words = text
    .replaceAll(/[^\p{L}\p{N} ]/gu, '')
    .slice(0, NAME_LETTERS)
    .trim()

  return `Computer voice - ${words}.wav`
}

/** Speaks a typed line on this computer and keeps it as a normal audio file. */
export async function speakText(line: VoiceLine, signal?: AbortSignal): Promise<UploadItem> {
  const { text, voice, language } = line

  if (!hasWords(text)) {
    throw new HttpError(400, 'Type some words to say')
  }

  if (text.length > maxLineOf(language)) {
    throw new HttpError(400, 'This line is too long')
  }

  const model = await voiceModel()
  const settings = await readVoiceSettings(model)

  const spoken = await speakLine({
    models: [
      modelFilePath({ model, name: 'duration_predictor.onnx' }),
      modelFilePath({ model, name: 'text_encoder.onnx' }),
      modelFilePath({ model, name: 'vector_estimator.onnx' }),
      modelFilePath({ model, name: 'vocoder.onnx' }),
    ],
    textIds: letterNumbers(spokenText(text, language), await readLetters(model)),
    style: await readVoiceStyle(model, voice),
    settings,
    signal,
  })

  const samples = withoutQuietEnds({
    samples: spoken,
    sampleRate: settings.sampleRate,
    keep: QUIET_SECONDS,
  })

  const bytes = new Uint8Array(wavFile([samples], settings.sampleRate))

  return saveFileUpload({
    bytes,
    originalName: fileName(text),
    sha256: createHash('sha256').update(bytes).digest('hex'),
    durationSec: samples.length / settings.sampleRate,
  })
}
