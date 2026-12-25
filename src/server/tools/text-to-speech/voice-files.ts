import 'server-only'

import fs from 'node:fs/promises'

import { z } from 'zod'

import type { BuiltinModel } from '@/core/models/model-schema'
import type { VoiceId } from '@/core/scene/voice-line'

import { modelFilePath } from '../../models/store'
import type { VoiceSettings } from './session'

const TensorSchema = z.object({
  data: z.array(z.array(z.array(z.number()))),
  dims: z.array(z.number().int().positive()).length(3),
})

const StyleSchema = z.object({ style_ttl: TensorSchema, style_dp: TensorSchema })
const LatentSchema = z.object({ latent_dim: z.number(), chunk_compress_factor: z.number() })
const SoundSchema = z.object({ sample_rate: z.number(), base_chunk_size: z.number() })
const SettingsSchema = z.object({ ttl: LatentSchema, ae: SoundSchema })
const LettersSchema = z.array(z.number().int())

interface StyleTensor {
  data: ArrayBuffer
  dims: number[]
}

/** How a voice sounds, and how it paces words. */
export interface VoiceStyle {
  styleTtl: StyleTensor
  styleDp: StyleTensor
}

async function readModelJson(model: BuiltinModel, name: string): Promise<unknown> {
  return JSON.parse(await fs.readFile(modelFilePath({ model, name }), 'utf8'))
}

function styleTensor(tensor: z.infer<typeof TensorSchema>): StyleTensor {
  return { data: Float32Array.from(tensor.data.flat(2)).buffer, dims: tensor.dims }
}

export async function readVoiceStyle(model: BuiltinModel, voice: VoiceId): Promise<VoiceStyle> {
  const style = StyleSchema.parse(await readModelJson(model, `${voice}.json`))

  return { styleTtl: styleTensor(style.style_ttl), styleDp: styleTensor(style.style_dp) }
}

export async function readVoiceSettings(model: BuiltinModel): Promise<VoiceSettings> {
  const { ttl, ae } = SettingsSchema.parse(await readModelJson(model, 'tts.json'))

  return {
    sampleRate: ae.sample_rate,
    latentSamples: ae.base_chunk_size * ttl.chunk_compress_factor,
    latentRows: ttl.latent_dim * ttl.chunk_compress_factor,
  }
}

/** Number of every letter, by its code. Below 0 the model does not know it. */
export async function readLetters(model: BuiltinModel): Promise<number[]> {
  return LettersSchema.parse(await readModelJson(model, 'unicode_indexer.json'))
}
