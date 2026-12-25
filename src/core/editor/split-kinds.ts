export const SPLIT_KINDS = ['scene', 'song'] as const

/** `scene` is for the sound of a video, `song` for music. */
export type SplitKind = (typeof SPLIT_KINDS)[number]

interface SplitInfo {
  label: string
  modelId: string
  modelFile: string

  /** What the model reads. */
  input: 'waves' | 'spectrum'

  /** Samples of one run at 44.1 kHz, and how many of them two runs share. */
  samples: number
  overlap: number

  /** Names in the order of the model. The last one gets everything the others leave. */
  parts: readonly string[]
}

export const SPLIT_INFO = {
  scene: {
    label: 'Voice, music, effects',
    modelId: 'tiger-dnr',
    modelFile: 'tiger.int8.onnx',
    input: 'spectrum',
    samples: 529_200,
    overlap: 44_100,
    parts: ['Voice', 'Music', 'Effects'],
  },
  song: {
    label: 'Song parts',
    modelId: 'htdemucs-6s',
    modelFile: 'htdemucs_6s_fp16weights.onnx',
    input: 'waves',
    samples: 343_980,
    overlap: 85_995,
    parts: ['Drums', 'Bass', 'Other', 'Vocals', 'Guitar', 'Piano'],
  },
} satisfies Record<SplitKind, SplitInfo>
