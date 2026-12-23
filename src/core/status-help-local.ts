import type { StatusHelp, StatusKey } from './status-help'

const FREE = 'No, it runs on your Mac'
const STOPS = 'No. The run stops with the app.'

const LOCAL_HELP: Partial<Record<StatusKey, Partial<StatusHelp>>> = {
  sending: { what: 'Handing the job to the MLX engine', charged: FREE, quit: STOPS },
  pending: { what: 'The MLX engine is starting it', cancel: 'Yes', charged: FREE, quit: STOPS },
  generating: {
    what: 'The model runs on your Mac',
    cancel: 'Yes, with Stop',
    charged: FREE,
    quit: STOPS,
  },
  queued_n: {
    what: 'Your Mac runs one job at a time, and this one is waiting for its turn',
    cancel: 'Yes, with Stop',
    charged: FREE,
    quit: 'No. Waiting runs are lost when the app closes.',
  },
  completed: { charged: FREE },
  failed: { charged: FREE },
}

interface LocalHelpOptions {
  key: StatusKey
  isLocal: boolean
}

/** Status help with the wording for a run on this Mac. */
export function localStatusHelp(help: StatusHelp, options: LocalHelpOptions): StatusHelp {
  const { key, isLocal } = options

  if (!isLocal) {
    return help
  }

  return { ...help, ...LOCAL_HELP[key] }
}
