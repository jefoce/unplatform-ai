import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { PresetIcon } from '@/core/presets/common/icon'
import type { AspectChoice, VideoQuality } from '@/core/presets/video/types'
import type { RefSlot } from '@/core/prompt-tokens'
import type { GenerationInput, GeneratorTab } from '@/core/schemas/generation-record'
import type { LocalRun } from '@/core/schemas/local-run'
import type { UploadItem } from '@/core/schemas/upload-item'

import type { GeneratorDraft } from './store-draft'

type MentionInserter = (slot: RefSlot) => void

type SlotFocuser = (slot: RefSlot, occurrence: number) => void

export interface RememberModelParams {
  id: string
  title: string
  badge: string | null
  icon: PresetIcon
}

export interface GeneratorState extends GeneratorDraft {
  uploadsById: UploadsById
  activeCount: number
  setActiveCount: (count: number) => void
  setPreset: (id: string) => void
  rememberModel: (params: RememberModelParams) => void
  setTab: (tab: GeneratorTab) => void
  setPrompt: (text: string) => void
  setAudio: (audio: boolean) => void
  setDuration: (duration: number) => void
  setAspectRatio: (aspectRatio: AspectChoice) => void
  setResolution: (resolution: string) => void
  setQuality: (quality: VideoQuality | null) => void
  setFrame: (slot: 'start' | 'end', upload: UploadItem | null) => void
  setEditSource: (upload: UploadItem | null) => void

  /** The clip gets the length of the track, as far as the model goes. */
  setAudioTrack: (upload: UploadItem | null) => void
  addReferences: (uploads: UploadItem[]) => void
  replaceReference: (id: string, upload: UploadItem) => void
  removeReference: (id: string) => void
  insertMention: (slot: RefSlot) => void
  focusSlot: (slot: RefSlot, occurrence: number) => void
  setSeed: (seed: number | null) => void
  setLocal: (local: LocalRun | null) => void
  toggleSeedLock: () => void
  loadInput: (input: GenerationInput, uploads: UploadItem[]) => string[]
  normalizeLoaded: () => void
  reset: () => void
  registerMentionInserter: (fn: MentionInserter | null) => void
  registerSlotFocuser: (fn: SlotFocuser | null) => void
  upsertUploads: (uploads: UploadItem[]) => void
}

export type GeneratorSetState = StoreApi<GeneratorState>['setState']

export type GeneratorGetState = StoreApi<GeneratorState>['getState']
