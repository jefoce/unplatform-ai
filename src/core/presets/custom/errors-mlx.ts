import type { Rule } from '../../provider-errors/types'

/** The engine writes the numbers into the text itself. */
function memoryDetail(raw: string): string {
  return raw.replace(/^.*?Not enough memory\. /, '')
}

/** The app or the engine wrote this for the user, behind a prefix for the rules. */
function ownText(raw: string): string {
  return raw.replace(/^(?:upai:job_failed: )?MLX: (?:Input: )?/, '')
}

const RESTART = 'Restart the app, then try again.'

/** Texts the engine itself writes. */
const RUN_RULES: readonly Rule[] = [
  {
    match: /^(?:upai:job_failed: )?Job cancelled/,
    title: 'This run was cancelled.',
    kind: 'provider',
    retry: true,
  },
  {
    match: /^upai:job_failed: MLX: Not enough memory\. /,
    title: 'Not enough memory for this run.',
    hint: memoryDetail,
    kind: 'input',
  },
  {
    match: /^upai:job_failed: MLX: Input: /,
    title: 'The engine cannot use one of the inputs.',
    hint: ownText,
    kind: 'input',
  },
  {
    match: /^MLX: /,
    title: 'This run was stopped.',
    hint: ownText,
    kind: 'provider',
    retry: true,
  },
  {
    match: 'upai:job_failed',
    title: 'The MLX engine failed this run.',
    kind: 'provider',
    retry: true,
  },
]

/** The same codes as a ComfyUI endpoint, in words for a run on this Mac. */
export const MLX_ERROR_RULES: readonly Rule[] = [
  ...RUN_RULES,
  {
    match: 'upai:invalid_request',
    title: 'The model does not accept these settings.',
    hint: 'Check the resolution, the length and the references.',
    kind: 'input',
  },
  {
    match: 'upai:model_not_found',
    title: 'This model is not on this Mac any more.',
    hint: 'Add it again in Settings, or pick another one.',
    kind: 'input',
  },
  {
    match: 'upai:workflow_invalid',
    title: 'The MLX engine cannot run this model.',
    kind: 'provider',
  },
  {
    match: 'upai:insufficient_storage',
    title: 'Not enough disk space.',
    hint: 'Free some space, then try again.',
    kind: 'provider',
  },
  {
    match: 'upai:too_large',
    title: 'The file is too large.',
    hint: 'Use a smaller file.',
    kind: 'input',
  },
  {
    match: 'upai:queue_full',
    title: 'The MLX queue is full.',
    hint: 'Wait and try again.',
    kind: 'busy',
    retry: true,
  },
  {
    match: 'upai:job_not_found',
    title: 'The MLX engine lost this run.',
    hint: 'Generate again.',
    kind: 'provider',
  },
  {
    match: 'upai:endpoint_removed',
    title: 'The MLX engine is not installed.',
    hint: 'Install it again in Settings.',
    kind: 'account',
  },
  {
    match: /upai:(?:timeout|internal)\b/,
    title: 'The MLX engine did not answer in time.',
    hint: 'Try again.',
    kind: 'provider',
    retry: true,
  },
  {
    match: /upai:(?:comfy_unavailable|unauthorized|forbidden|config_invalid)\b/,
    title: 'The MLX engine is not running.',
    hint: RESTART,
    kind: 'provider',
    retry: true,
  },
]
