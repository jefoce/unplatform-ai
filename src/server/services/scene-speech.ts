import 'server-only'

import type { SpeechFrames } from '@/core/scene/speech'
import type { VoiceLine } from '@/core/scene/voice-line'
import type { UploadItem } from '@/core/schemas/upload-item'

import { makeSpeech, type MakeSpeechParams } from '../tools/lip-sync/run'
import { speakText } from '../tools/text-to-speech/run'

/** Mouth movement for a voice. */
export async function speakScene(params: MakeSpeechParams): Promise<SpeechFrames> {
  return makeSpeech(params)
}

/** A typed line as a voice file. */
export async function speakSceneLine(line: VoiceLine, signal: AbortSignal): Promise<UploadItem> {
  return speakText(line, signal)
}
