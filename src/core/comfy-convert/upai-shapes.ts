import { type NewPort } from './edit'

/** Node shapes of pack 0.2.0. Widget order matters: ComfyUI reads saved values by position. */
export interface UpaiNode {
  inputs: readonly NewPort[]
  widgets: readonly (readonly [name: string, type: string])[]
  outputs: readonly NewPort[]
  size: readonly [number, number]
}

export const NODES = {
  UPAIModel: {
    inputs: [{ name: 'limits', type: 'UPAI_LIMITS' }],
    widgets: [
      ['id', 'STRING'],
      ['name', 'STRING'],
      ['description', 'STRING'],
      ['kind', 'COMBO'],
      ['enabled', 'BOOLEAN'],
      ['price_per_run_usd', 'FLOAT'],
      ['role', 'COMBO'],
      ['prompt_reference_label', 'STRING'],
      ['prompt_reference_label_image', 'STRING'],
      ['prompt_reference_label_video', 'STRING'],
      ['prompt_reference_label_audio', 'STRING'],
    ],
    outputs: [{ name: 'model', type: 'UPAI_MODEL' }],
    size: [320, 330],
  },
  UPAIPrompt: {
    inputs: [],
    widgets: [
      ['text', 'STRING'],
      ['negative', 'STRING'],
      ['required', 'BOOLEAN'],
      ['max_chars', 'INT'],
    ],
    outputs: [
      { name: 'prompt', type: 'STRING' },
      { name: 'negative', type: 'STRING' },
    ],
    size: [320, 260],
  },
  UPAISettings: {
    inputs: [],
    widgets: [
      ['resolutions', 'STRING'],
      ['aspect_ratios', 'STRING'],
      ['default_resolution', 'STRING'],
      ['default_aspect_ratio', 'STRING'],
      ['align', 'INT'],
      ['size_overrides', 'STRING'],
      ['duration_min', 'FLOAT'],
      ['duration_max', 'FLOAT'],
      ['duration_default', 'FLOAT'],
      ['duration_step', 'FLOAT'],
      ['fps', 'FLOAT'],
      ['frame_mod', 'INT'],
      ['frame_add', 'INT'],
      ['count_max', 'INT'],
      ['count_mode', 'COMBO'],
      ['test_resolution', 'STRING'],
      ['test_aspect_ratio', 'STRING'],
      ['test_duration', 'FLOAT'],
      ['test_count', 'INT'],
      ['test_seed', 'INT'],
    ],
    outputs: [
      { name: 'width', type: 'INT' },
      { name: 'height', type: 'INT' },
      { name: 'frames', type: 'INT' },
      { name: 'fps', type: 'FLOAT' },
      { name: 'duration', type: 'FLOAT' },
      { name: 'count', type: 'INT' },
      { name: 'seed', type: 'INT' },
    ],
    size: [320, 640],
  },
  UPAIImageRef: {
    inputs: [],
    widgets: [
      ['index', 'INT'],
      ['required', 'BOOLEAN'],
      ['image', 'COMBO'],
    ],
    outputs: [
      { name: 'image', type: 'IMAGE' },
      { name: 'mask', type: 'MASK' },
      { name: 'present', type: 'BOOLEAN' },
      { name: 'width', type: 'INT' },
      { name: 'height', type: 'INT' },
    ],
    size: [320, 360],
  },
  UPAIVideoRef: {
    inputs: [],
    widgets: [
      ['index', 'INT'],
      ['required', 'BOOLEAN'],
      ['video', 'COMBO'],
    ],
    outputs: [
      { name: 'video', type: 'VIDEO' },
      { name: 'present', type: 'BOOLEAN' },
      { name: 'fps', type: 'FLOAT' },
      { name: 'duration', type: 'FLOAT' },
      { name: 'frame_count', type: 'INT' },
    ],
    size: [320, 360],
  },
  UPAIAudioRef: {
    inputs: [],
    widgets: [
      ['index', 'INT'],
      ['required', 'BOOLEAN'],
      ['audio', 'STRING'],
    ],
    outputs: [
      { name: 'audio', type: 'AUDIO' },
      { name: 'present', type: 'BOOLEAN' },
      { name: 'duration', type: 'FLOAT' },
    ],
    size: [320, 150],
  },
  UPAIStartFrame: {
    inputs: [],
    widgets: [
      ['required', 'BOOLEAN'],
      ['image', 'COMBO'],
    ],
    outputs: [
      { name: 'image', type: 'IMAGE' },
      { name: 'present', type: 'BOOLEAN' },
    ],
    size: [320, 330],
  },
  UPAIEndFrame: {
    inputs: [],
    widgets: [
      ['required', 'BOOLEAN'],
      ['image', 'COMBO'],
    ],
    outputs: [
      { name: 'image', type: 'IMAGE' },
      { name: 'present', type: 'BOOLEAN' },
    ],
    size: [320, 330],
  },
  UPAIMask: {
    inputs: [
      { name: 'clip', type: 'CLIP' },
      { name: 'conditioning', type: 'CONDITIONING' },
    ],
    widgets: [
      ['index', 'INT'],
      ['image_index', 'INT'],
      ['required', 'BOOLEAN'],
      ['invert', 'BOOLEAN'],
      ['grow', 'INT'],
      ['blur', 'INT'],
      ['mask', 'COMBO'],
    ],
    outputs: [
      { name: 'mask', type: 'MASK' },
      { name: 'image', type: 'IMAGE' },
      { name: 'present', type: 'BOOLEAN' },
    ],
    size: [320, 400],
  },
  UPAIOutput: {
    inputs: [
      { name: 'model', type: 'UPAI_MODEL' },
      { name: 'images', type: 'IMAGE,VIDEO' },
      { name: 'video', type: 'VIDEO' },
      { name: 'audio', type: 'AUDIO' },
      { name: 'mask', type: 'MASK' },
    ],
    widgets: [
      ['format', 'COMBO'],
      ['crf', 'INT'],
      ['preview', 'BOOLEAN'],
      ['upai_job', 'STRING'],
      ['mask_output', 'BOOLEAN'],
      ['fps', 'FLOAT'],
    ],
    outputs: [],
    size: [320, 400],
  },
  ComfySwitchNode: {
    inputs: [
      { name: 'on_false', type: '*' },
      { name: 'on_true', type: '*' },
    ],
    widgets: [['switch', 'BOOLEAN']],
    outputs: [{ name: 'output', type: '*' }],
    size: [240, 80],
  },
  GetVideoComponents: {
    inputs: [{ name: 'video', type: 'VIDEO' }],
    widgets: [],
    outputs: [
      { name: 'images', type: 'IMAGE' },
      { name: 'audio', type: 'AUDIO' },
      { name: 'fps', type: 'FLOAT' },
    ],
    size: [240, 80],
  },
  GetImageSize: {
    inputs: [{ name: 'image', type: 'IMAGE' }],
    widgets: [],
    outputs: [
      { name: 'width', type: 'INT' },
      { name: 'height', type: 'INT' },
      { name: 'batch_size', type: 'INT' },
    ],
    size: [240, 80],
  },
  ComfyMathExpression: {
    inputs: [{ name: 'values.a', type: 'FLOAT,INT,BOOLEAN' }],
    widgets: [['expression', 'STRING']],
    outputs: [
      { name: 'FLOAT', type: 'FLOAT' },
      { name: 'INT', type: 'INT' },
      { name: 'BOOL', type: 'BOOLEAN' },
    ],
    size: [320, 120],
  },
} as const satisfies Record<string, UpaiNode>

export type UpaiNodeType = keyof typeof NODES
