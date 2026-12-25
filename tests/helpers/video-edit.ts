import type { GenerationInput } from '../../src/core/schemas/generation-record'
import type { UploadItem } from '../../src/core/schemas/upload-item'

/** A clip that every Edit model accepts. */
export function editClip(overrides: Partial<UploadItem> = {}): UploadItem {
  return {
    id: 'clip',
    source: 'file',
    kind: 'video',
    mime: 'video/mp4',
    ext: '.mp4',
    originalName: 'clip.mp4',
    sizeBytes: 5 * 1024 * 1024,
    width: 1280,
    height: 720,
    durationSec: 10,
    createdAt: '2026-12-23T00:00:00.000Z',
    ...overrides,
  }
}

export function editImage(id: string): UploadItem {
  return editClip({
    id,
    kind: 'image',
    mime: 'image/png',
    ext: '.png',
    originalName: `${id}.png`,
    durationSec: undefined,
  })
}

export function editInput(
  presetId: string,
  overrides: Partial<GenerationInput> = {},
): GenerationInput {
  return {
    presetId,
    tab: 'edit',
    prompt: 'Make it night',
    audio: true,
    duration: 5,
    aspectRatio: '16:9',
    resolution: '720p',
    quality: null,
    frames: { start: null, end: null },
    references: [],
    editSource: 'clip',
    seed: 7,
    ...overrides,
  }
}
