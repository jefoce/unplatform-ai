import { REMOTE_LINK_TTL_SEC } from '../constants'
import { R2_RULES } from './r2'
import type { Rule } from './types'

export const INTERRUPT_SENDING_TEXT =
  'Interrupted while sending. Check OpenRouter activity before rerun, the job may exist.'

export const JOB_LOST_TEXT = 'Job not found on OpenRouter'

export const ENDPOINT_REMOVED_TEXT = 'upai:endpoint_removed: Endpoint removed'

export const VIDEO_TIMEOUT_TEXT = 'upai:timeout: Video job did not finish in time'

/** Local runs live in memory, so they end with the app. */
export const MLX_INTERRUPTED_TEXT = 'MLX: The app closed during this run. Run it again.'

/** On a clip that waits for an update of the engine that did not work. */
export const MLX_UPDATE_FAILED_TEXT = 'The MLX engine was not updated'
export const MLX_REMOVED_TEXT = 'MLX: The model or the engine was removed during this run.'

export const COPY_EXPIRED_TEXT = 'OpenRouter copy expired before download'

export const APP_RULES: readonly Rule[] = [
  ...R2_RULES,
  {
    match:
      /audio\s+(?:off|disabled?)\b.*(?:not\s+supported|unsupported)|(?:not\s+supported|unsupported).*audio\s+(?:off|disabled?)\b|audio\s+cannot\s+be\s+(?:turned\s+)?(?:off|disabled?)|generate_audio\s*(?:=|:)?\s*false.*(?:not\s+supported|unsupported)|(?:not\s+supported|unsupported).*generate_audio/i,
    title: 'This model always generates audio.',
    hint: 'Audio cannot be turned off.',
    kind: 'input',
  },
  {
    match: 'Interrupted while sending',
    title: 'The app closed while sending.',
    hint: 'Check OpenRouter activity before rerun, the job may exist.',
    kind: 'app',
  },
  {
    match: 'Interrupted while uploading inputs',
    title: 'The upload was interrupted.',
    hint: 'Reuse the settings and try again.',
    kind: 'app',
  },
  {
    match: 'Not started: the app was closed before it was sent',
    title: 'The app closed before sending.',
    hint: 'Reuse to send it again.',
    kind: 'app',
  },
  {
    match: COPY_EXPIRED_TEXT,
    title: 'The finished video was not saved.',
    hint: 'OpenRouter no longer had the file. Check OpenRouter activity for the charge.',
    kind: 'app',
  },
  {
    match: 'Job expired',
    title: 'The model did not finish in time.',
    hint: 'Try again.',
    kind: 'app',
  },
  {
    match: 'Disk is full',
    title: 'The disk is full.',
    hint: 'Free some space. The download retries every minute.',
    kind: 'app',
  },
  {
    match: 'Download failed',
    title: 'The video could not be saved.',
    hint: 'Try the download again.',
    kind: 'app',
  },
  {
    match: JOB_LOST_TEXT,
    title: 'OpenRouter no longer has this job.',
    hint: 'Check OpenRouter activity before trying again.',
    kind: 'app',
  },
  {
    match: 'OpenRouter auth failed',
    title: 'OpenRouter rejected the key.',
    hint: 'Open Settings and paste a valid key.',
    kind: 'account',
  },
  {
    match: 'key is not set',
    title: 'Your OpenRouter key is not set.',
    hint: 'Open Settings and paste a key.',
    kind: 'account',
  },
  {
    match: 'Input file was removed before submit',
    title: 'A reference was removed before sending.',
    hint: 'Reuse the settings and add it again.',
    kind: 'app',
  },
  {
    match: 'Inputs too large in total',
    title: 'The references are too large together.',
    hint: 'Use fewer or smaller files.',
    kind: 'input',
  },
  {
    match: "R2 is at the app's",
    title: 'Cloud storage is full.',
    hint: `References used in the last ${REMOTE_LINK_TTL_SEC / 3600} hours cannot be removed yet. Try again later, or use shorter clips.`,
    kind: 'app',
  },
]
